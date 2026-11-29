/* CareerGraph AI – frontend for the existing FastAPI backend.
   Endpoints are discovered from /openapi.json at start-up (nothing is invented).
   If auto-detection picks the wrong route, override it in CONFIG.ENDPOINTS, e.g.
   ENDPOINTS: { analyze: { path: '/analyze', method: 'post' } }                    */
const CONFIG = { API_BASE: localStorage.getItem('cg_api') || '', ENDPOINTS: {} };

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const state = { spec: null, ep: {}, result: store.get('cg_result', null), careers: null, career: null, charts: [], tags: [], view: 'overview' };
const icons = () => window.lucide && lucide.createIcons();
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function toast(msg, type = '') {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 4000);
}
const empty = (ic, title, text, label, view) => `<div class="card empty"><i data-lucide="${ic}"></i><h3>${esc(title)}</h3><p>${esc(text)}</p>${label ? `<p><button class="btn pri" data-go="${view}">${esc(label)}</button></p>` : ''}</div>`;
const unsupported = (feature, change) => `<div class="note"><b>${esc(feature)} isn't available from the backend yet.</b><br>Required backend change: ${esc(change)}</div>`;
const skeleton = () => '<div class="grid g4"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div><div class="skel" style="margin-top:16px;height:280px"></div>';

/* ---------- API layer (OpenAPI discovery + tolerant normalisers) ---------- */
const resolve = n => (n && n.$ref) ? n.$ref.replace('#/', '').split('/').reduce((o, k) => o?.[k], state.spec) : n;

async function discover() {
  try {
    state.spec = await (await fetch(CONFIG.API_BASE + '/openapi.json')).json();
    const routes = {analyze:['/api/resume','post'],recommend:['/api/recommend','post'],gap:['/api/skill-gap','post'],roadmap:['/api/roadmap','post'],history:['/api/history','get'],careers:['/api/catalog','get'],historyItem:['/api/history/{id}','get']};
    for (const [key,[path,method]] of Object.entries(routes)) {
      const op = state.spec.paths[path]?.[method];
      state.ep[key] = op ? {path,method,op} : null;
    }
    if (Object.values(state.ep).some(e=>!e)) throw new Error('Backend version mismatch');
    $('#apiPill').textContent = 'API connected'; $('#apiPill').className = 'pill ok';
  } catch {
    $('#apiPill').textContent = 'API unreachable'; $('#apiPill').className = 'pill bad';
    toast('Could not read /openapi.json. Is the backend running?', 'err');
  }
}

/* Build a request body from the endpoint's own schema. ctx = {file,text,skills,domain,career,id} */
function buildBody(ep, ctx) {
  if (ep.path === '/api/resume') { const fd = new FormData(); fd.append('file',ctx.file); return fd; }
  const skills = [ctx.text, ...(ctx.skills || [])].filter(Boolean).join(' ').slice(0,20000);
  if (ep.path === '/api/recommend') return {skills,domain:ctx.domain || 'Any',weight:ctx.weight ?? .65,hours:ctx.hours ?? 5};
  return {career:ctx.career,skills,hours:ctx.hours ?? state.result?.hours ?? 5};
}

async function request(ep, ctx = {}, onProgress) {
  if (!ep) throw new Error('This endpoint is not available on the backend.');
  const qs = new URLSearchParams(); let path = ep.path;
  (ep.op?.parameters || []).forEach(p => {
    const n = p.name.toLowerCase();
    const v = /skill/.test(n) ? (ctx.skills || []).join(',') : /career|role|title|job/.test(n) ? ctx.career : /^id$|_id$/.test(n) ? ctx.id : ctx[n];
    if (v == null || v === '') return;
    p.in === 'path' ? path = path.replace(`{${p.name}}`, encodeURIComponent(v)) : qs.set(p.name, v);
  });
  const url = CONFIG.API_BASE + path + (qs.toString() ? '?' + qs : '');
  const method = ep.method.toUpperCase();
  const body = method === 'GET' ? null : buildBody(ep, ctx);
  if (body instanceof FormData && onProgress) return xhr(url, method, body, onProgress);
  const opts = { method, headers: {} };
  if (body instanceof FormData) opts.body = body;
  else if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(await errText(r));
  return r.json();
}
const errText = async r => { try { const d = (await r.json()).detail; return typeof d === 'string' ? d : Array.isArray(d) ? d.map(x => `${x.loc.join('.')}: ${x.msg}`).join('; ') : `Request failed (${r.status})`; } catch { return `Request failed (${r.status})`; } };
const xhr = (url, method, body, onProgress) => new Promise((res, rej) => {
  const x = new XMLHttpRequest(); x.open(method, url);
  x.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total * 100);
  x.onload = () => { try { const j = JSON.parse(x.responseText); x.status < 300 ? res(j) : rej(new Error(typeof j.detail === 'string' ? j.detail : `Request failed (${x.status})`)); } catch { rej(new Error(`Request failed (${x.status})`)); } };
  x.onerror = () => rej(new Error('Network error. Is the backend running?')); x.send(body);
});

const pick = (o, ks) => { for (const k of ks) if (o && o[k] != null) return o[k]; };
const arr = v => Array.isArray(v) ? v.map(i => typeof i === 'object' ? pick(i, ['skill', 'name']) : i) : (v && typeof v === 'object' ? Object.values(v).flat() : (v ? String(v).split(/,\s*/) : []));
const pct = v => { const n = parseFloat(v); return isNaN(n) ? null : Math.round(n * 10) / 10; };
const normRec = r => ({
  eligibility: pct(pick(r, ['eligibility', 'coverage'])),
  compatibility: pct(pick(r, ['compatibility', 'score'])),
  status: r.status,
  fullyQualified: r.fully_qualified,
  title: pick(r, ['career', 'role', 'title', 'name', 'career_title', 'job_role']) || 'Unknown role',
  domain: pick(r, ['domain', 'category', 'field']),
  score: pct(pick(r, ['score', 'compatibility', 'compatibility_score', 'match_score', 'match_percentage', 'final_score', 'match'])),
  matched: arr(pick(r, ['matched_skills', 'matched', 'skills_matched'])),
  missing: arr(pick(r, ['missing_skills', 'missing', 'skills_missing'])),
  breakdown: pick(r, ['breakdown', 'score_breakdown', 'components', 'explanation']) || {coverage:r.coverage,text_similarity:r.text_similarity},
  description: pick(r, ['description', 'summary']),
  required: arr(pick(r, ['required_skills', 'skills']))
});
function normResult(r) {
  const list = Array.isArray(r) ? r : pick(r, ['recommendations', 'careers', 'results', 'top_careers', 'matches', 'top_recommendations']) || [];
  return { skills: pick(r, ['detected', 'skills', 'extracted_skills', 'detected_skills', 'skills_detected']) || [], recs: list.map(normRec), at: Date.now() };
}
const flat = s => arr(s);
const BUCKETS = {
  Programming: /^(python|java|c\+\+|c#|c|javascript|typescript|go|rust|r|php|kotlin|swift|scala|bash|sql)$/i,
  Databases: /sql|mongo|postgres|mysql|sqlite|redis|oracle|cassandra|database/i,
  Frameworks: /react|angular|vue|django|flask|fastapi|spring|node|express|\.net|bootstrap|tailwind|next/i,
  'Machine learning': /machine|deep|learning|tensorflow|pytorch|keras|scikit|nlp|pandas|numpy|neural|vision|statistic/i
};
function categorize(skills) {
  if (skills && !Array.isArray(skills) && typeof skills === 'object') return Object.fromEntries(Object.entries(skills).map(([k, v]) => [k, arr(v)]));
  const out = {};
  flat(skills).forEach(s => { const k = Object.keys(BUCKETS).find(b => BUCKETS[b].test(s)) || 'Other technologies'; (out[k] ||= []).push(s); });
  return out;
}
const best = () => state.result?.recs.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
const tagList = (l, c = '') => `<div class="tags">${l.length ? l.map(s => `<span class="tag ${c}">${esc(s)}</span>`).join('') : '<span class="sub" style="margin:0">None</span>'}</div>`;
let PAL = ['#8B5CF6', '#22D3EE', '#10B981', '#F472B6', '#FBBF24', '#60A5FA'];
const THEMES = [['dark', 'Midnight', ['#080D19', '#8B5CF6', '#22D3EE']], ['light', 'Daylight', ['#F4F6FB', '#7C3AED', '#0891B2']], ['ocean', 'Ocean', ['#061320', '#3B82F6', '#2DD4BF']], ['sunset', 'Sunset', ['#150B10', '#FB923C', '#F43F5E']], ['forest', 'Forest', ['#06130D', '#10B981', '#A3E635']]];
function applyTheme(n) {
  if (!THEMES.some(t => t[0] === n)) n = 'dark';
  document.documentElement.dataset.theme = n; localStorage.setItem('cg_theme', n);
  PAL = [1, 2, 3, 4, 5, 6].map(i => css('--p' + i));
  const l = $('#themeLbl'); if (l) l.textContent = THEMES.find(t => t[0] === n)[1];
}
const scoreColor = v => v == null ? '#94A3B8' : v >= 75 ? '#10B981' : v >= 50 ? '#22D3EE' : v >= 30 ? '#FBBF24' : '#F472B6';
const ring = (v, size = 76) => { const r = 30, c = 2 * Math.PI * r; return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 76 76" width="${size}" height="${size}"><circle class="bg" cx="38" cy="38" r="${r}"/><circle class="fg" style="stroke:${scoreColor(v)};color:${scoreColor(v)}" cx="38" cy="38" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-off="${c * (1 - (v || 0) / 100)}"/></svg><b>${v == null ? '–' : Math.round(v) + '%'}</b></div>`; };
const bars = o => Object.entries(o || {}).filter(([, v]) => typeof v === 'number').map(([k, v]) => { const p = pct(v); return `<div style="margin:8px 0"><div class="row sp"><small>${esc(k.replace(/_/g, ' '))}</small><small>${p}%</small></div><div class="bar"><i style="width:${p}%"></i></div></div>`; }).join('');
const eligibility = r => {
  const total = (r.matched?.length || 0) + (r.missing?.length || 0);
  return r.eligibility ?? (total ? Math.round(1000 * r.matched.length / total) / 10 : null);
};
const eligibilityBlock = r => {
  const e = eligibility(r);
  return `<div style="margin:12px 0"><div class="row sp"><small>Skill Eligibility</small><b>${e == null ? '–' : e + '%'}</b></div>${e == null ? '' : `<div class="bar" style="margin-top:6px"><i style="width:${Math.max(0, Math.min(100,e))}%;background:#10B981"></i></div>`}${e === 100 ? '<p style="color:var(--ok);margin-top:6px">✓ All required skills matched</p>' : ''}</div>`;
};
const compatibilityRing = (r, size=76) => `<div style="text-align:center">${ring(r.score,size)}<small class="sub">Compatibility</small></div>`;
const when = d => {
    if (!d) return '–';

    let value = typeof d === "string" ? d.replace(" ", "T") : new Date(d).toISOString();

    // Treat SQLite timestamps as UTC
    if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value)) {
        value += "Z";
    }

    const t = new Date(value);

    return isNaN(t) ? '–' : t.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short"
    });
};

function mkChart(el, cfg) {
  if (!window.Chart) { if(el) el.parentElement.textContent='Charts unavailable: connect to the internet to load Chart.js.'; return; }
  Chart.defaults.color = css('--mut'); Chart.defaults.font.family = css('--font');
  const c = new Chart(el, cfg); state.charts.push(c); return c;
}
const grid = () => ({ color: css('--line') });

/* ---------- views ---------- */
const NAV = [['overview', 'Overview', 'layout-dashboard'], ['analyzer', 'Resume Analyzer', 'file-scan'], ['recs', 'Career Recommendations', 'sparkles'], ['gap', 'Skill Gap Analysis', 'radar'], ['roadmap', 'Learning Roadmap', 'route'], ['explorer', 'Career Explorer', 'compass'], ['history', 'Analysis History', 'history'], ['settings', 'Settings', 'settings']];
const noResult = () => empty('file-scan', 'No analysis yet', 'Upload a resume or add your skills to see results here.', 'Analyze my profile', 'analyzer');

const views = {
  async overview(m) {
    const r = state.result, b = best(), name = store.get('cg_name', '');
    let hist = null; try { hist = state.ep.history ? await request(state.ep.history) : null; } catch {}
    const hl = hist ? (Array.isArray(hist) ? hist : pick(hist, ['history', 'items', 'results']) || []).slice(0, 4) : [];
    m.innerHTML = `<h2>Welcome back${name ? ', ' + esc(name) : ''}</h2><p class="sub">Your career intelligence summary, computed from your latest analysis.</p>
    <div class="banner"><div><h3>${b ? `Your strongest match is ${esc(b.title)}` : 'Find the career your skills already fit'}</h3><p class="sub" style="margin:4px 0 0">${b ? `${b.missing.length} skill${b.missing.length === 1 ? '' : 's'} stand between you and full readiness.` : 'Upload a resume and the recommendation engine ranks careers and finds your skill gaps.'}</p></div>
    <div class="row"><button class="btn pri" data-go="analyzer"><i data-lucide="upload"></i>Upload resume</button><button class="btn" data-go="explorer"><i data-lucide="compass"></i>Explore careers</button></div></div>
    ${r ? `<div class="grid g4">${[['Skills detected', flat(r.skills).length, '', 'cpu'], ['Career matches', r.recs.length, '', 'briefcase'], ['Best career compatibility', b?.score ?? 0, '%', 'target'], ['Skill eligibility (top role)', eligibility(b || {}) ?? 0, '%', 'puzzle']].map(([l, v, s, ic]) => `<div class="card stat"><div class="ic"><i data-lucide="${ic}"></i></div><b data-count="${v}" data-suf="${s || ''}">0</b><span>${l}</span></div>`).join('')}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Career compatibility</h3><div class="chart"><canvas id="c1"></canvas></div></div><div class="card"><h3>Skill distribution</h3><div class="chart"><canvas id="c2"></canvas></div></div></div>
    <h3 style="margin:24px 0 10px">Top recommended careers</h3><div class="grid g3">${r.recs.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3).map(x => `<div class="card row">${compatibilityRing(x)}<div><h3>${esc(x.title)}</h3><small class="sub">${esc(x.domain || '')}</small>${eligibilityBlock(x)}</div></div>`).join('')}</div>` : `<div style="margin-top:16px">${noResult()}</div>`}
    <h3 style="margin:24px 0 10px">Recent analyses</h3>${hl.length ? `<div class="card scroll">${histTable(hl)}</div>` : (state.ep.history ? empty('history', 'No saved analyses', 'Completed analyses appear here.') : unsupported('History', 'expose a GET history endpoint.'))}`;
    if (r) {
      const top = r.recs.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 6);
      mkChart($('#c1'), { type: 'bar', data: { labels: top.map(x => x.title), datasets: [{ data: top.map(x => x.score), backgroundColor: top.map((_, i) => PAL[i % PAL.length]), borderRadius: 6 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { max: 100, grid: grid() }, y: { grid: { display: false } } } } });
      const cats = categorize(r.skills);
      mkChart($('#c2'), { type: 'radar', data: { labels: Object.keys(cats), datasets: [{ label: 'Skills', data: Object.values(cats).map(v => v.length), borderColor: css('--cy'), backgroundColor: 'rgba(34,211,238,.25)', pointBackgroundColor: PAL, pointRadius: 4 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { r: { grid: grid(), angleLines: grid(), ticks: { precision: 0, backdropColor: 'transparent' } } } } });
    }
  },

  async analyzer(m) {
    m.innerHTML = `<h2>Resume Analyzer</h2><p class="sub">Upload a PDF or TXT resume, paste its text, or add skills by hand. You can combine all three.</p>
    <div class="grid g2"><div class="card"><div class="drop" id="drop" tabindex="0" role="button" aria-label="Upload resume"><i data-lucide="upload-cloud"></i><p><b>Drop a resume here</b> or press to browse</p><small>PDF or TXT, up to 5 MB</small><input type="file" id="file" accept=".pdf,.txt,application/pdf,text/plain" hidden></div>
    <div id="fileInfo" style="display:none;margin-top:12px"><div class="row sp"><small id="fname"></small><button class="btn ghost" id="rmFile" aria-label="Remove file"><i data-lucide="x"></i></button></div><div class="bar"><i id="up" style="width:0"></i></div></div>
    <label for="txt">Resume text</label><textarea id="txt" placeholder="Paste resume text here"></textarea></div>
    <div class="card"><label for="skIn" style="margin-top:0">Skills</label><div class="row"><input id="skIn" placeholder="Type a skill and press Enter"><button class="btn" id="addSk">Add</button></div><div class="tags" id="tagBox" style="margin-top:12px"></div>
    <label for="dom">Career domain</label><select id="dom"><option value="">Any domain</option></select>
    <label for="weight">Skill coverage weight (%)</label><input id="weight" type="number" min="0" max="100" value="65"><label for="hours">Weekly study hours</label><input id="hours" type="number" min="1" max="40" value="5"><div class="row" style="margin-top:18px"><button class="btn pri" id="go"><i data-lucide="sparkles"></i>Analyze my profile</button></div><div id="out"></div></div></div>
    <div id="extracted" style="margin-top:16px"></div>`;
    if (state.ep.careers) { try { await loadCareers(); [...new Set(state.careers.map(c => c.domain).filter(Boolean))].forEach(d => $('#dom').insertAdjacentHTML('beforeend', `<option>${esc(d)}</option>`)); } catch {} }
    let file = null;
    const paint = () => { $('#tagBox').innerHTML = state.tags.map((t, i) => `<span class="tag">${esc(t)}<button data-rm="${i}" aria-label="Remove ${esc(t)}">×</button></span>`).join(''); };
    const add = () => { const v = $('#skIn').value.split(',').map(s => s.trim()).filter(Boolean); v.forEach(s => !state.tags.some(t => t.toLowerCase() === s.toLowerCase()) && state.tags.push(s)); $('#skIn').value = ''; paint(); };
    const setFile = f => {
      if (!f) return;
      if (!/\.(pdf|txt)$/i.test(f.name)) return toast('Only PDF and TXT files are supported.', 'err');
      if (f.size > 5000000) return toast('File is larger than 5 MB.', 'err');
      file = f; $('#fileInfo').style.display = ''; $('#fname').textContent = `${f.name} (${Math.round(f.size / 1024)} KB)`; $('#up').style.width = '0';
    };
    $('#drop').onclick = () => $('#file').click();
    $('#drop').onkeydown = e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), $('#file').click());
    $('#file').onchange = e => setFile(e.target.files[0]);
    ['dragover', 'dragleave', 'drop'].forEach(ev => $('#drop').addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.toggle('over', ev === 'dragover'); if (ev === 'drop') setFile(e.dataTransfer.files[0]); }));
    $('#rmFile').onclick = () => { file = null; $('#file').value = ''; $('#fileInfo').style.display = 'none'; };
    $('#skIn').onkeydown = e => e.key === 'Enter' && (e.preventDefault(), add());
    $('#addSk').onclick = add;
    $('#tagBox').onclick = e => { const i = e.target.dataset.rm; if (i != null) { state.tags.splice(i, 1); paint(); } };
    paint();
    $('#go').onclick = async () => {
      add(); const text = $('#txt').value.trim(), out = $('#out');
      if (!file && !text && !state.tags.length) { out.innerHTML = '<div class="msg err">Add a resume file, resume text, or at least one skill.</div>'; return; }
      if (!state.ep.recommend || (file && !state.ep.analyze)) { out.innerHTML = '<div class="msg err">The backend exposes no analysis endpoint.</div>'; return; }
      $('#go').disabled = true; out.innerHTML = '<div class="loader" aria-label="Analyzing"><i></i><i></i><i></i></div><p class="sub" style="text-align:center">Extracting skills and ranking careers…</p>';
      try {
        const ctx = {file,text,skills:state.tags,domain:$('#dom').value,weight:Number($('#weight')?.value || 65)/100,hours:Number($('#hours')?.value || 5)}; if (!$('#weight').checkValidity() || !$('#hours').checkValidity()) throw new Error('Enter weight 0–100 and weekly hours 1–40.');
        if (file) { const raw = await request(state.ep.analyze,ctx,p => $('#up').style.width=p+'%'); ctx.text = [text,raw.text].filter(Boolean).join(' '); }
        const res = normResult(await request(state.ep.recommend,ctx)); res.hours=ctx.hours;
        state.result = res; store.set('cg_result', res); $('#up').style.width = '100%';
        out.innerHTML = `<div class="msg good">Analysis complete: ${flat(res.skills).length} skills, ${res.recs.length} career matches.</div>`;
        toast('Analysis complete', 'ok');
        const cats = categorize(res.skills);
        $('#extracted').innerHTML = `<div class="card"><h3>Extracted skills</h3>${Object.keys(cats).length ? Object.entries(cats).map(([k, v], i) => `<p class="sub" style="margin:14px 0 6px">${esc(k)}</p>${tagList(v, 'cat' + (i % 5))}`).join('') : '<p class="sub">The backend returned no skills field.</p>'}<p style="margin-top:16px"><button class="btn pri" data-go="recs">View recommendations</button></p></div>`;
      } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; toast(e.message, 'err'); }
      $('#go').disabled = false;
    };
  },

  async recs(m) {
    if (!state.result) return m.innerHTML = noResult();
    const recs = state.result.recs, doms = [...new Set(recs.map(r => r.domain).filter(Boolean))];
    m.innerHTML = `<h2>Career Recommendations</h2><p class="sub">Ranked by the recommendation engine against your detected skills.</p>
    <div class="row" style="margin-bottom:14px"><input id="q" placeholder="Search roles or skills" aria-label="Search"><select id="so" aria-label="Sort"><option value="s">Highest score</option><option value="a">Name A–Z</option><option value="m">Fewest missing skills</option></select>
    <select id="fd" aria-label="Domain"><option value="">All domains</option>${doms.map(d => `<option>${esc(d)}</option>`).join('')}</select><button class="btn" id="vw" aria-label="Toggle grid or list"><i data-lucide="list"></i></button></div><div id="cards" class="grid g3"></div>`;
    const draw = () => {
      const q = $('#q').value.toLowerCase(), d = $('#fd').value, s = $('#so').value;
      const l = recs.filter(r => (!d || r.domain === d) && (r.title + r.matched + r.missing).toLowerCase().includes(q)).sort((a, b) => s === 'a' ? a.title.localeCompare(b.title) : s === 'm' ? a.missing.length - b.missing.length : (b.score ?? 0) - (a.score ?? 0));
      $('#cards').innerHTML = l.length ? l.map(r => `<article class="card"><div class="row sp"><div><h3>${esc(r.title)}</h3><small class="sub">${esc(r.domain || 'Domain not provided')}</small></div>${compatibilityRing(r)}</div>${eligibilityBlock(r)}
      ${r.description ? `<p class="sub" style="margin:10px 0">${esc(r.description)}</p>` : ''}<p class="sub" style="margin:10px 0 6px">Matched</p>${tagList(r.matched, 'ok')}<p class="sub" style="margin:10px 0 6px">Missing</p>${r.missing.length ? tagList(r.missing, 'bad') : '<span style="color:var(--ok)">No skill gaps detected</span>'}
      ${r.breakdown && typeof r.breakdown === 'object' ? `<div style="margin-top:12px">${bars(r.breakdown)}</div>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn" data-detail="${esc(r.title)}">View career details</button><button class="btn pri" data-road="${esc(r.title)}">View learning roadmap</button></div></article>`).join('') : empty('search-x', 'No matches', 'Try a different search or filter.');
      icons(); animateRings();
    };
    ['input', 'change'].forEach(e => m.addEventListener(e, draw)); draw();
    $('#vw').onclick = () => $('#cards').classList.toggle('g3');
  },

  async gap(m) {
    if (!state.result) return m.innerHTML = noResult();
    const recs = state.result.recs; if (!recs.length) return m.innerHTML = empty('radar', 'No recommendations', 'The analysis returned no careers to compare.');
    const idx = Math.max(0, recs.findIndex(r => r.title === state.career));
    m.innerHTML = `<h2>Skill Gap Analysis</h2><p class="sub">Your skills compared with what the selected career requires.</p><div class="row" style="margin-bottom:16px"><select id="pick" aria-label="Career">${recs.map((r, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></div><div id="gp"></div>`;
    const draw = async () => {
      state.charts.forEach(c => c.destroy()); state.charts = [];
      let r = recs[$('#pick').value];
      if (state.ep.gap) { try { const g = normRec(await request(state.ep.gap, { career: r.title, skills: flat(state.result.skills), domain: r.domain })); r = { ...r, matched: g.matched.length ? g.matched : r.matched, missing: g.missing.length ? g.missing : r.missing, breakdown: r.breakdown || g.breakdown }; } catch {} }
      const labels = [...r.matched, ...r.missing];
      $('#gp').innerHTML = `<div class="grid g2"><div class="card row">${compatibilityRing(r, 110)}<div><h3>Career compatibility</h3><p class="sub" style="margin:0">${r.matched.length} of ${labels.length} required skills matched.</p>${eligibilityBlock(r)}</div></div>
      <div class="card"><h3>Improvement priorities</h3>${r.missing.length ? `<ol style="padding-left:20px;margin-top:8px">${r.missing.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '<p class="sub">No missing skills. You match every listed requirement.</p>'}</div>
      <div class="card"><h3>Skills radar</h3>${labels.length ? '<div class="chart"><canvas id="rd"></canvas></div>' : '<p class="sub">No skill lists in the response.</p>'}</div>
      <div class="card"><h3>Score breakdown</h3>${r.breakdown && typeof r.breakdown === 'object' && bars(r.breakdown) ? bars(r.breakdown) : '<p class="sub">The backend did not return score components for this career.</p>'}</div>
      <div class="card"><h3>Matched skills</h3>${tagList(r.matched, 'ok')}</div><div class="card"><h3>Missing skills</h3>${tagList(r.missing, 'bad')}</div></div>`;
      icons(); animateRings();
      if (labels.length) mkChart($('#rd'), { type: 'radar', data: { labels, datasets: [{ label: 'You have', data: labels.map(l => r.matched.includes(l) ? 1 : 0), borderColor: css('--ok'), backgroundColor: 'rgba(16,185,129,.2)' }, { label: 'Required', data: labels.map(() => 1), borderColor: css('--vio'), backgroundColor: 'rgba(139,92,246,.1)' }] }, options: { maintainAspectRatio: false, scales: { r: { min: 0, max: 1, ticks: { display: false }, grid: grid(), angleLines: grid() } } } });
    };
    $('#pick').onchange = draw; draw();
  },

  async roadmap(m) {
    const careers = state.result?.recs || [];
    if (!careers.length) return m.innerHTML = noResult();
    const title = state.career || best()?.title;
    m.innerHTML = `<h2>Learning Roadmap</h2><p class="sub">Durations are estimates and vary with your pace.</p><div class="row" style="margin-bottom:16px"><select id="rc" aria-label="Career">${careers.map(c => `<option ${c.title === title ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></div><div id="rm"></div>`;
    const draw = async () => {
      const t = $('#rc').value, box = $('#rm');
      if (!state.ep.roadmap) return box.innerHTML = unsupported('Learning roadmap', 'add an endpoint that returns ordered milestones (title, skills, duration) for a career.');
      box.innerHTML = skeleton();
      try {
        const rec = careers.find(c => c.title === t);
        const raw = await request(state.ep.roadmap, { career: t, skills: flat(state.result.skills), domain: rec?.domain });
        const steps = (Array.isArray(raw) ? raw : pick(raw, ['roadmap', 'steps', 'milestones', 'weeks', 'plan', 'learning_path']) || []).map((s, i) => typeof s === 'string' ? { title: s } : s);
        if (!steps.length) return box.innerHTML = empty('route', 'No missing skills', 'You match all listed skills for this career.');
        const key = 'cg_prog_' + t + JSON.stringify(steps.map(s=>s.title)), done = new Set(store.get(key, []));
        box.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="row sp"><b>Progress</b><small id="pt"></small></div><div class="bar" style="margin-top:8px"><i id="pb"></i></div></div><div class="tl">${steps.map((s, i) => {
          const name = pick(s, ['title', 'milestone', 'name', 'topic', 'skill']) || `Milestone ${i + 1}`, wk = pick(s, ['week', 'weeks', 'phase']), dur = pick(s, ['duration', 'estimated_duration', 'estimated_time', 'time', 'hours']), sk = arr(pick(s, ['skills', 'skills_to_learn', 'topics'])), ds = pick(s, ['description', 'details', 'summary']);
          return `<details class="card ms" data-i="${i}"><summary><input type="checkbox" style="width:auto" aria-label="Mark ${esc(name)} complete" ${done.has(i) ? 'checked' : ''}><span>${wk ? 'Week ' + esc(wk) + ': ' : ''}${esc(name)}</span>${dur ? `<small class="pill" style="margin-left:auto">≈ ${esc(dur)} (estimate)</small>` : ''}</summary>${ds ? `<p class="sub">${esc(ds)}</p>` : ''}${sk.length ? tagList(sk) : ''}</details>`;
        }).join('')}</div>`;
        const upd = () => { const n = $$('.ms input').filter(c => c.checked).length, p = Math.round(n / steps.length * 100); $('#pb').style.width = p + '%'; $('#pt').textContent = `${n} of ${steps.length} complete (${p}%)`; $$('.ms').forEach(e => e.classList.toggle('done', e.querySelector('input').checked)); store.set(key, $$('.ms').filter(e => e.querySelector('input').checked).map(e => +e.dataset.i)); };
        $$('.ms input').forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = upd; }); upd();
      } catch (e) { box.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
    };
    $('#rc').onchange = draw; draw();
  },

  async explorer(m) {
    m.innerHTML = '<h2>Career Explorer</h2><p class="sub">Browse the career catalog and compare up to three roles.</p><div id="ex"></div>';
    if (!state.ep.careers) return $('#ex').innerHTML = unsupported('Career catalog', 'add a GET endpoint listing careers with domain, description and required skills.');
    try { await loadCareers(); } catch (e) { return $('#ex').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
    const doms = [...new Set(state.careers.map(c => c.domain).filter(Boolean))]; let dom = '', cmp = new Set();
    $('#ex').innerHTML = `<div class="chips" id="ch"><button class="chip on" data-d="">All</button>${doms.map(d => `<button class="chip" data-d="${esc(d)}">${esc(d)}</button>`).join('')}</div><div class="row" style="margin-bottom:14px"><input id="eq" placeholder="Search careers or skills" aria-label="Search careers"></div><div id="cmp"></div><div class="grid g3" id="cl"></div>`;
    const draw = () => {
      const q = $('#eq').value.toLowerCase(), l = state.careers.filter(c => (!dom || c.domain === dom) && (c.title + c.required).toLowerCase().includes(q));
      $('#cl').innerHTML = l.length ? l.map(c => `<article class="card"><h3>${esc(c.title)}</h3><small class="sub">${esc(c.domain || '')}</small>${c.description ? `<p class="sub" style="margin:8px 0">${esc(c.description)}</p>` : ''}${tagList(c.required)}<label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" style="width:auto" data-cmp="${esc(c.title)}" ${cmp.has(c.title) ? 'checked' : ''}>Compare</label></article>`).join('') : empty('search-x', 'No careers found', 'Try another search or domain.');
      const sel = state.careers.filter(c => cmp.has(c.title));
      $('#cmp').innerHTML = sel.length > 1 ? `<div class="card scroll" style="margin-bottom:16px"><table><tr><th>Role</th><th>Domain</th><th>Required skills</th></tr>${sel.map(c => `<tr><td>${esc(c.title)}</td><td>${esc(c.domain || '–')}</td><td>${tagList(c.required)}</td></tr>`).join('')}</table></div>` : '';
    };
    $('#ch').onclick = e => { if (e.target.dataset.d == null) return; dom = e.target.dataset.d; $$('.chip').forEach(c => c.classList.toggle('on', c === e.target)); draw(); };
    $('#eq').oninput = draw;
    $('#cl').onchange = e => { const t = e.target.dataset.cmp; if (!t) return; if (e.target.checked) { if (cmp.size >= 3) { e.target.checked = false; return toast('Compare up to three careers.'); } cmp.add(t); } else cmp.delete(t); draw(); };
    draw();
  },

  async history(m) {
    m.innerHTML = '<h2>Analysis History</h2><p class="sub">Earlier analyses saved by the backend.</p><div id="hs"></div>';
    if (!state.ep.history) return $('#hs').innerHTML = unsupported('History', 'expose a GET history endpoint.');
    $('#hs').innerHTML = skeleton();
    try {
      const raw = await request(state.ep.history), l = Array.isArray(raw) ? raw : pick(raw, ['history', 'items', 'results']) || [];
      $('#hs').innerHTML = l.length ? `<div class="card scroll">${histTable(l, true)}</div>` : empty('history', 'No analyses yet', 'Run your first analysis to start your history.', 'Analyze my profile', 'analyzer');
      window._hist = l; icons();
    } catch (e) { $('#hs').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
  },

  async settings(m) {
    m.innerHTML = `<h2>Settings</h2><div class="grid g2"><div class="card"><h3>Theme</h3><div class="swatches">${THEMES.map(([k, n, c]) => `<button class="sw ${document.documentElement.dataset.theme === k ? 'on' : ''}" data-tp="${k}" aria-pressed="${document.documentElement.dataset.theme === k}"><span>${c.map(x => `<i style="background:${x}"></i>`).join('')}</span>${n}</button>`).join('')}</div></div><div class="card"><label for="nm" style="margin-top:0">Display name</label><input id="nm" value="${esc(store.get('cg_name', ''))}"><label for="api">Backend URL (blank = same origin)</label><input id="api" value="${esc(CONFIG.API_BASE)}" placeholder="http://127.0.0.1:8000"><div class="row" style="margin-top:14px"><button class="btn pri" id="sv">Save</button><button class="btn" id="cl">Clear saved progress</button></div></div>
    <div class="card"><h3>Detected endpoints</h3><table>${Object.entries(state.ep).map(([k, e]) => `<tr><td>${k}</td><td>${e ? `<code>${e.method.toUpperCase()} ${esc(e.path)}</code>` : '<span class="tag bad">not found</span>'}</td></tr>`).join('')}</table></div></div>`;
    $$('[data-tp]').forEach(b => b.onclick = () => { applyTheme(b.dataset.tp); go('settings'); });
    $('#sv').onclick = () => { store.set('cg_name', $('#nm').value.trim()); localStorage.setItem('cg_api', $('#api').value.trim()); toast('Settings saved. Reloading…', 'ok'); setTimeout(() => location.reload(), 600); };
    $('#cl').onclick = () => { Object.keys(localStorage).filter(k => k.startsWith('cg_prog_') || k === 'cg_result').forEach(k => localStorage.removeItem(k)); state.result = null; toast('Saved progress cleared', 'ok'); };
  }
};

/* ---------- shared pieces ---------- */
async function loadCareers() {
  if (state.careers) return;
  const raw = await request(state.ep.careers);
  state.careers = (Array.isArray(raw) ? raw : pick(raw, ['role_details', 'careers', 'items', 'results', 'catalog']) || Object.entries(raw).map(([k, v]) => ({ title: k, ...v }))).map(normRec);
}
function histTable(l, detail) {
  return `<table><tr><th>Date (IST)</th><th>Top role</th><th>Compatibility</th><th>Skill Eligibility</th>${detail ? '<th></th>' : ''}</tr>${l.map((h, i) => {
    const res = normResult(h), top = res.recs[0] || normRec(h), sc = top.score ?? pct(pick(h, ['score', 'best_score']));
    return `<tr><td>${when(pick(h, ['created_at', 'timestamp', 'date', 'analyzed_at']))}</td><td>${esc(top.title === 'Unknown role' ? '–' : top.title)}</td><td>${sc == null ? '–' : sc + '%'}</td><td>${eligibility(top) == null ? '–' : eligibility(top) + '%'}</td>${detail ? `<td><button class="btn" data-hist="${i}">View details</button></td>` : ''}</tr>`;
  }).join('')}</table>`;
}
function animateRings() { requestAnimationFrame(() => $$('.ring .fg').forEach(c => c.style.strokeDashoffset = c.dataset.off)); }
function animateCounters() {
  $$('[data-count]').forEach(el => { const to = +el.dataset.count, suf = el.dataset.suf || '', t0 = performance.now(); const f = t => { const p = Math.min(1, (t - t0) / 700); el.textContent = Math.round(to * p) + suf; if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); });
}
function dialog(html) { $('#dlgBody').innerHTML = html; $('#dlg').showModal(); }

/* ---------- router & shell ---------- */
async function go(name) {
  state.view = name; state.charts.forEach(c => c.destroy()); state.charts = [];
  $$('.nav a').forEach(a => { a.classList.toggle('on', a.dataset.v === name); a.ariaCurrent = a.dataset.v === name ? 'page' : null; });
  $('#title').textContent = NAV.find(n => n[0] === name)[1]; history.replaceState(null, '', '#' + name);
  const m = $('#view'); m.innerHTML = skeleton(); m.classList.remove('in'); void m.offsetWidth; m.classList.add('in');
  try { await views[name](m); } catch (e) { m.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
  icons(); animateCounters(); animateRings(); document.body.classList.remove('drawer');
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-go],[data-v],[data-road],[data-detail],[data-hist]'); if (!t) return;
  if (t.dataset.go || t.dataset.v) { e.preventDefault(); go(t.dataset.go || t.dataset.v); }
  else if (t.dataset.road) { state.career = t.dataset.road; go('roadmap'); }
  else if (t.dataset.detail) {
    const r = state.result.recs.find(x => x.title === t.dataset.detail);
    dialog(`<h3>${esc(r.title)}</h3><p class="sub">${esc(r.domain || '')}</p><p>${esc(r.description || 'No description supplied by the backend.')}</p>${r.required.length ? `<p class="sub">Required skills</p>${tagList(r.required)}` : ''}<p class="sub">Matched</p>${tagList(r.matched, 'ok')}<p class="sub">Missing</p>${tagList(r.missing, 'bad')}${eligibilityBlock(r)}${compatibilityRing(r)}`);
  } else if (t.dataset.hist) {
    let h = window._hist[t.dataset.hist]; try { if (h.id && state.ep.historyItem) h = await request(state.ep.historyItem,{id:h.id}); } catch(e) { toast(e.message,'err'); } const res = normResult(h);
    dialog(`<h3>Analysis from ${when(pick(h, ['created_at', 'timestamp', 'date', 'analyzed_at']))}</h3>${res.recs.length ? res.recs.map(r => `<div class="row sp" style="margin:12px 0"><div><b>${esc(r.title)}</b>${eligibilityBlock(r)}<small>Missing skills</small>${r.missing.length ? tagList(r.missing, 'bad') : '<p style="color:var(--ok)">All required skills matched</p>'}</div>${compatibilityRing(r, 60)}</div>`).join('') : '<p class="sub">This record holds no recommendation details.</p>'}${flat(res.skills).length ? `<p class="sub">Skills</p>${tagList(flat(res.skills))}` : ''}`);
    animateRings();
  }
});
$('#dlgClose').onclick = () => $('#dlg').close();
$('#menuBtn').onclick = () => document.body.classList.add('drawer'); $('#scrim').onclick = () => document.body.classList.remove('drawer');
$('#collapseBtn').onclick = () => { const c = document.body.classList.toggle('collapsed'); store.set('cg_collapsed', c); };
$('#themeBtn').onclick = () => { const i = THEMES.findIndex(t => t[0] === document.documentElement.dataset.theme); applyTheme(THEMES[(i + 1) % THEMES.length][0]); go(state.view); toast('Theme: ' + THEMES.find(t => t[0] === document.documentElement.dataset.theme)[1]); };

(async function init() {
  $('#nav').innerHTML = NAV.map(([v, l, i]) => `<a href="#${v}" data-v="${v}"><i data-lucide="${i}"></i><span class="lbl">${l}</span></a>`).join('');
  if (store.get('cg_collapsed', false)) document.body.classList.add('collapsed');
  const nm = store.get('cg_name', ''); if (nm) { $('#meName').textContent = nm; $('#av').textContent = nm[0].toUpperCase(); }
  applyTheme(localStorage.getItem('cg_theme') || 'dark');
  await discover(); const h = location.hash.slice(1); go(views[h] ? h : 'overview');
})();
