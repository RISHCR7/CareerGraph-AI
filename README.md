<div align="center">

# ◈ CareerGraph AI

### Intelligent Career & Skill Gap Recommendation System

**Discover your next career. Understand your skill gaps. Build your roadmap.**

![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Scikit-learn](https://img.shields.io/badge/Scikit--learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [API](#api-reference)

</div>

---

## Overview

CareerGraph AI is an end-to-end career intelligence application that helps students and aspiring technology professionals discover suitable career paths based on their existing skills. It combines resume text extraction, natural language processing and hybrid recommendation techniques with an interactive analytics dashboard.

Developed as an MCA Recommender Systems mini-project, it demonstrates a complete workflow from user input to explainable recommendations and personalized learning plans.

| 16 career roles | 5 career domains | Top 5 recommendations |
| :---: | :---: | :---: |
| Curated technology catalog | AI, Analytics, Engineering, Security, Infrastructure | Ranked by profile compatibility |

## Features

| Module | Capabilities |
|---|---|
| **Resume Analyzer** | PDF/TXT upload, text extraction and manual skill input |
| **Career Recommendations** | Hybrid ranking, domain filtering and adjustable skill coverage weight |
| **Skill Gap Analysis** | Matched and missing skills, coverage and similarity breakdown |
| **Learning Roadmap** | Skill-specific milestones based on available weekly study hours |
| **Career Explorer** | Browse, search and compare career roles |
| **Analysis History** | SQLite-backed records and individual analysis details |
| **Interactive Dashboard** | Responsive interface, charts, theme switching and learning progress tracking |

## Dashboard preview

<!-- Add your own screenshots to docs/screenshots/ and uncomment these lines.
![Overview dashboard](docs/screenshots/dashboard.png)
![Resume analyzer](docs/screenshots/resume-analyzer.png)
![Career recommendations](docs/screenshots/recommendations.png)
![Skill gap analysis](docs/screenshots/skill-gap.png)
![Learning roadmap](docs/screenshots/roadmap.png)
-->

The dashboard brings resume analysis, career discovery, skill analytics and learning plans into one workspace.

## Architecture

```mermaid
flowchart TD
    A[Resume PDF / TXT or manual skills] --> B[FastAPI backend]
    B --> C[Text extraction and skill matching]
    C --> D[Skill coverage]
    C --> E[TF-IDF and cosine similarity]
    F[Curated career catalog] --> D
    F --> E
    D --> G[Weighted hybrid ranking]
    E --> G
    G --> H[Top career recommendations]
    H --> I[Skill gap analysis]
    I --> J[Personalized learning roadmap]
    H --> K[(SQLite history)]
    J --> L[Interactive dashboard]
    K --> L
```

## Recommendation methodology

The engine combines knowledge-based skill matching with content-based text similarity.

1. Extract text from the uploaded resume or accept manually entered skills.
2. Detect known skills using case-insensitive matching against the career catalog.
3. Represent the profile and career descriptions using TF-IDF unigram and bigram features.
4. Calculate cosine similarity and required-skill coverage for each eligible role.
5. Apply the selected domain constraint and rank the top five careers.
6. Generate a roadmap from missing skills and the user's weekly study hours.

**Hybrid score**

$$S = 100 \times [wC + (1-w)T]$$

Where $C$ is the fraction of required skills matched, $T$ is cosine similarity, and $w$ is the adjustable skill coverage weight (default: 0.65).

Scores represent relative profile compatibility, not hiring probabilities. Roadmap durations use an illustrative estimate of 10 study hours per missing skill, rounded up to whole weeks.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Visualization | Chart.js, Lucide icons |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Recommendation engine | Scikit-learn, TF-IDF, cosine similarity |
| Resume processing | pypdf, Python text processing |
| Database | SQLite |
| Development | VS Code, Git, GitHub |

## Getting started

### Prerequisites

- Python 3.11 or 3.12 recommended
- Git and VS Code
- Internet connection for dependency installation and frontend CDN assets

Download or clone this repository using the **Code** button on GitHub, then open the project folder in VS Code.

### Windows (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --reload
```

### macOS / Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app:app --reload
```

| Service | Local URL |
|---|---|
| Application | http://127.0.0.1:8000 |
| Swagger UI | http://127.0.0.1:8000/docs |
| OpenAPI schema | http://127.0.0.1:8000/openapi.json |

FastAPI serves both the frontend and backend. No separate Live Server or paid API key is required. Stop the server with `Ctrl+C`.

## Quick demo

1. Open Resume Analyzer and upload a fictional sample resume from `samples/`.
2. Select a career domain or leave it set to Any.
3. Set skill coverage weight and weekly study hours, then analyze the profile.
4. Explore the ranked careers and their matched and missing skills.
5. Open the learning roadmap and review the milestones.
6. Visit Analysis History to review saved results.

Alternatively, try this manual skill profile:

```text
Python, SQL, Pandas, Statistics, Machine Learning, Power BI, Git
```

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/resume` | Extract resume text (multipart file upload) |
| POST | `/api/recommend` | Generate and save recommendations |
| POST | `/api/skill-gap` | Analyze gaps for a selected career |
| POST | `/api/roadmap` | Generate learning milestones |
| GET | `/api/catalog` | Retrieve career catalog |
| GET | `/api/history` | Retrieve recent analyses |
| GET | `/api/history/{id}` | Retrieve an individual analysis |
| DELETE | `/api/history` | Clear analysis history |

Example request body for `POST /api/recommend`:

```json
{
  "skills": "Python, SQL, Pandas, Statistics, Machine Learning",
  "domain": "Any",
  "weight": 0.65,
  "hours": 5
}
```

## Project structure

```text
CareerGraphAI/
├── .vscode/
│   └── launch.json
├── static/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── samples/
│   ├── Sample_Resume_Aarav.pdf
│   └── Sample_Resume_Aarav.txt
├── app.py
├── test_app.py
├── requirements.txt
├── README.md
└── career.db              # Generated locally; do not commit
```

## Testing

Run the included API integration checks with the server stopped:

```powershell
.\.venv\Scripts\python.exe test_app.py
```

The final project test suite uses a temporary database. On Windows, ensure SQLite connections are explicitly closed to avoid temporary-file cleanup errors. Browser interactions should also be verified manually.

## Limitations & future scope

- The career catalog is curated, not connected to live job listings.
- TF-IDF is lexical text matching, not a pretrained transformer or LLM.
- PDF extraction requires selectable text; scanned documents need OCR.
- Learning durations are estimates and resource links are search links, not verified courses.
- The application is designed for local academic use and does not implement authentication.
- Future improvements include semantic embeddings, live job-market integration, authenticated profiles and recommendation evaluation on real user feedback.

## Privacy

Resume processing takes place in the local backend. Analysis results are stored in SQLite. Do not commit personal resumes, database files, credentials or virtual environments to GitHub. Use fictional samples for demonstrations.

---

<div align="center">

### Developed by Rudraksh Dosi

**MCA · Recommender Systems Mini Project**

If you find this project useful, consider giving the repository a ⭐.

</div>
