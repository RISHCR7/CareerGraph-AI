from fastapi.testclient import TestClient
import app
from pathlib import Path
from tempfile import TemporaryDirectory

def test_all():
    original=app.ROOT
    try:
        with TemporaryDirectory() as tmp:
            app.ROOT=Path(tmp)
            c=TestClient(app.app)
            assert c.get('/').status_code==200
            assert c.get('/static/app.js').status_code==200
            assert len(c.get('/api/catalog').json()['role_details'])==16
            for f in (original/'samples').glob('*'):
                r=c.post('/api/resume',files={'file':(f.name,f.read_bytes())}); assert r.status_code==200,r.text
                r=c.post('/api/recommend',json={'skills':r.json()['text'],'hours':5}); assert r.status_code==200,r.text
                data=r.json(); assert data['results'][0]['title']=='Data Scientist'
                p={'career':'Data Scientist','skills':', '.join(data['detected']),'hours':5}
                assert c.post('/api/skill-gap',json=p).json()['missing']==['deep learning']
                assert c.post('/api/roadmap',json=p).json()['roadmap'][0]['duration']=='2 week(s)'
                assert c.post('/api/roadmap',json={**p,'hours':10}).json()['roadmap'][0]['duration']=='1 week(s)'
            h=c.get('/api/history').json(); assert c.get('/api/history/'+str(h[0]['id'])).status_code==200
            assert c.post('/api/recommend',json={'skills':'Python SQL','domain':'AI'}).status_code==200
            assert c.post('/api/recommend',json={'skills':''}).status_code==422
            assert c.post('/api/resume',files={'file':('bad.exe',b'x')}).status_code==400
            assert c.get('/api/history/99999').status_code==404
            print('All API integration checks passed; existing history untouched.')
    finally: app.ROOT=original
if __name__=='__main__': test_all()
