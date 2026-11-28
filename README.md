# CareerGraph AI
Local full-stack career recommendation academic prototype. Open this folder in VS Code with Python 3.11 or 3.12 installed.

## Windows terminal setup
```
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app:app --reload
```
Open http://127.0.0.1:8000 in your browser. API documentation: http://127.0.0.1:8000/docs. Stop with Ctrl+C. If Python 3.12 is installed instead, use `py -3.12`.

## Test
Stop the server first, then run `.venv\Scripts\python.exe test_app.py`. This smoke test clears local analysis history.

## Method
The curated 16-role catalog is illustrative, not live job-market data. Exact skill coverage and TF-IDF cosine similarity are combined using an adjustable weight. Domain constraints filter results. Skill gaps drive a sequential roadmap with an illustrative 10-hour estimate per skill. Scores are ranking scores, not probabilities. No pretrained semantic model or LLM is used. PDF extraction requires selectable text. SQLite stores detected skills and top role, not raw resumes. No authentication; intended for local use only. Resource links are search links, not verified courses.

## Updated dashboard
The supplied HTML/CSS/JS dashboard replaces the original frontend. Run `python -m uvicorn app:app --reload` and open http://127.0.0.1:8000. The backend now exposes role details and saves complete new analysis results. Older history entries may lack scores. Chart.js, Lucide and Google Fonts load from CDNs; internet is needed for those assets. Browser UI has not been tested. Recommendation algorithm unchanged.

## Final integration update
Explicit API mappings, two-stage resume extraction and recommendation, catalog role_details mapping, dedicated skill-gap/roadmap/history-detail APIs, and isolated tests. Run `python test_app.py` to test without modifying your own history. A fresh database is created automatically; copy your old career.db only if you want to retain previous history. Roadmap duration is an illustrative 10 hours per missing skill. Browser UI not tested. Use Ctrl+Shift+R after restarting and re-run an analysis to refresh older cached results.
