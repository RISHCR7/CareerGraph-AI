from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from contextlib import contextmanager
from pathlib import Path
from pypdf import PdfReader
import sqlite3, json, io, re
ROOT=Path(__file__).parent
app=FastAPI(title='CareerGraph AI')
roles=[('Data Analyst','Analytics','excel,sql,python,power bi,statistics,tableau'),('Data Scientist','AI','python,statistics,machine learning,sql,pandas,deep learning'),('ML Engineer','AI','python,machine learning,pytorch,docker,fastapi,mlops'),('Data Engineer','Analytics','python,sql,spark,airflow,kafka,aws'),('Backend Engineer','Engineering','python,fastapi,sql,git,docker,rest api'),('Frontend Engineer','Engineering','javascript,html,css,react,git,typescript'),('Full Stack Engineer','Engineering','javascript,react,python,sql,git,rest api'),('Cloud Engineer','Infrastructure','aws,linux,docker,kubernetes,terraform,networking'),('DevOps Engineer','Infrastructure','linux,git,docker,kubernetes,jenkins,terraform'),('Security Analyst','Security','networking,linux,siem,python,incident response,security'),('AI Application Engineer','AI','python,llm,rag,fastapi,vector search,docker'),('Business Intelligence Developer','Analytics','sql,power bi,excel,dax,data modeling,tableau'),('NLP Engineer','AI','python,nlp,pytorch,transformers,machine learning,statistics'),('QA Automation Engineer','Engineering','python,selenium,pytest,git,rest api,sql'),('Database Engineer','Analytics','sql,postgresql,data modeling,linux,python,backup'),('Platform Engineer','Infrastructure','linux,kubernetes,terraform,docker,python,aws')]
roles=[dict(title=t,domain=d,skills=s.split(','),description=f"{t} career in {d}, using {s.replace(chr(44), chr(44)+chr(32))}.") for t,d,s in roles]
allskills=sorted({s for r in roles for s in r['skills']})
vec=TfidfVectorizer(ngram_range=(1,2)); matrix=vec.fit_transform([r['title']+' '+r['domain']+' '+' '.join(r['skills']) for r in roles])
class Profile(BaseModel):
    skills:str=Field(min_length=1,max_length=20000)
    domain:str='Any'
    weight:float=Field(default=.65,ge=0,le=1)
    hours:int=Field(default=5,ge=1,le=40)
@contextmanager
def connect():
    db = sqlite3.connect(ROOT / 'career.db')
    try:
        db.execute('CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP, result TEXT)')
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

def recommend(p):
    found = {s for s in allskills if re.search(r'(?<!\w)' + re.escape(s) + r'(?!\w)', p.skills.lower())}
    sim = cosine_similarity(vec.transform([p.skills]), matrix)[0]
    out = []
    for i, r in enumerate(roles):
        if p.domain != 'Any' and r['domain'] != p.domain:
            continue
        matched = [s for s in r['skills'] if s in found]
        missing = [s for s in r['skills'] if s not in found]
        coverage = len(matched) / len(r['skills'])
        similarity = float(sim[i])
        score = p.weight * coverage + (1 - p.weight) * similarity
        eligibility = round(coverage * 100, 1)
        compatibility = round(score * 100, 1)
        status = ('All required skills matched' if not missing else
                  'High skill coverage' if eligibility >= 75 else
                  'Partial skill coverage' if eligibility >= 50 else 'Needs skill development')
        out.append({**r, 'matched': matched, 'missing': missing,
                    'score': compatibility, 'coverage': eligibility,
                    'text_similarity': round(similarity * 100, 1),
                    'eligibility': eligibility, 'compatibility': compatibility,
                    'status': status, 'fully_qualified': not missing,
                    'matched_count': len(matched), 'missing_count': len(missing),
                    'required_count': len(r['skills']),
                    'roadmap': [{'skill': s, 'weeks': max(1, (10+p.hours-1)//p.hours),
                                 'task': f'Complete a tutorial and build a small practical exercise using {s}.',
                                 'resource': 'https://www.google.com/search?q='+s.replace(' ','+')+'+official+documentation'} for s in missing]})
    return {'detected': sorted(found), 'results': sorted(out, key=lambda r: -r['score'])[:5]}
@app.get('/api/catalog')
def catalog(): return {'skills':allskills,'domains':sorted({r['domain'] for r in roles}),'roles':len(roles),'role_details':roles}
@app.post('/api/recommend')
def run(p:Profile):
    if p.domain not in ['Any']+[r['domain'] for r in roles]: raise HTTPException(400,'Unknown domain')
    result=recommend(p)
    with connect() as db: db.execute('INSERT INTO history(result) VALUES (?)',(json.dumps({**result,'top':result['results'][0]['title']}),))
    return result
@app.get('/api/history')
def history():
    with connect() as db: return [{'id':i,'date':d,**json.loads(r)} for i,d,r in db.execute('SELECT id,created,result FROM history ORDER BY id DESC LIMIT 10')]
@app.delete('/api/history')
def clear():
    with connect() as db: db.execute('DELETE FROM history')
    return {'ok':True}
@app.post('/api/resume')
async def resume(file:UploadFile=File(...)):
    data=await file.read(5_000_001)
    if len(data)>5_000_000: raise HTTPException(413,'Maximum file size is 5 MB')
    try:
        if file.filename.lower().endswith('.pdf'): text=' '.join(p.extract_text() or '' for p in PdfReader(io.BytesIO(data)).pages)
        elif file.filename.lower().endswith('.txt'): text=data.decode('utf-8')
        else: raise HTTPException(400,'Use PDF or TXT')
    except HTTPException: raise
    except Exception: raise HTTPException(400,'Unable to read resume')
    if not text.strip(): raise HTTPException(400,'No text found; scanned PDFs require OCR')
    return {'text':text[:20000]}
class CareerProfile(BaseModel):
    career: str
    skills: str = Field(default='', max_length=20000)
    hours: int = Field(default=5, ge=1, le=40)
    weight: float = Field(default=.65, ge=0, le=1)

def career_details(p):
    role = next((r for r in roles if r['title'] == p.career), None)
    if role is None: raise HTTPException(404, 'Unknown career')
    found = {s for s in allskills if re.search(r'(?<!\w)'+re.escape(s)+r'(?!\w)', p.skills.lower())}
    matched = [s for s in role['skills'] if s in found]
    missing = [s for s in role['skills'] if s not in found]
    return {**role, 'matched': matched, 'missing': missing, 'coverage': round(100*len(matched)/len(role['skills']),1)}

@app.post('/api/skill-gap')
def skill_gap(p: CareerProfile):
    return career_details(p)

@app.post('/api/roadmap')
def roadmap(p: CareerProfile):
    details = career_details(p)
    weeks = max(1, (10+p.hours-1)//p.hours)
    return {'roadmap': [{'title': s, 'skills': [s], 'week': f'{i*weeks+1}–{(i+1)*weeks}' if weeks>1 else str(i+1), 'duration': f'{weeks} week(s)', 'description': f'Study {s} fundamentals, complete a practical exercise and document your work in a portfolio.', 'hours': 10} for i,s in enumerate(details['missing'])]}

@app.get('/api/history/{id}')
def history_item(id: int):
    with connect() as db:
        row = db.execute('SELECT created,result FROM history WHERE id=?',(id,)).fetchone()
    if row is None: raise HTTPException(404, 'Analysis not found')
    return {'id':id,'date':row[0],**json.loads(row[1])}

app.mount('/static',StaticFiles(directory=ROOT/'static'),name='assets')
app.mount('/',StaticFiles(directory=ROOT/'static',html=True),name='frontend')
