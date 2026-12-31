# PunarNirman

React + Vite frontend with a FastAPI backend. The landing page and existing buyer/seller workflows remain in place; Login and Sign Up open as modal overlays in the app header.

## Requirements

- Node.js 18 or newer
- Python 3.10 or newer

## Run locally

Open two terminals in the project folder.

**Terminal 1 — backend**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
$env:JWT_SECRET_KEY = "<set a unique random secret of at least 32 characters>"
python -m uvicorn app.main:app --reload --port 8001
```

Generate a secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"` and set it in the environment before starting the backend. Keep the value private and stable across restarts. The backend creates its SQLite account/session database automatically. Production requires `JWT_SECRET_KEY`; for HTTPS deployment, set `APP_ENV=production` and `AUTH_COOKIE_SECURE=true`.

The API health check is at `http://127.0.0.1:8001/api/health`.

**Terminal 2 — frontend**

```powershell
npm install
npm run dev
```

Open the local address printed by Vite. Its existing `/api` proxy forwards to port 8001.

## Authentication and roles

- Sign Up creates a buyer or seller account after validating name, email, phone, password confirmation, and terms acceptance. Passwords are hashed with Argon2; JWT sessions are stored in an HttpOnly, SameSite cookie and can be revoked by logging out.
- Login checks the selected role against the account. Remember Me extends the session from eight hours to 30 days. Passwords are never stored in browser storage.
- Email uniqueness and account data are stored in SQLite. Set `AUTH_DATABASE_PATH` to choose another database location.
- The Forgot Password link explains that recovery is not configured because this project has no reset endpoint or email delivery service.
- The existing sample listings use `seller@demo.com` as their owner. To manage those listings, create a seller account with that email; no preset password or demo login exists. Seller-created listings can be edited and deleted only by their owner.
- The existing sample scans, assessments, enquiries, requests, listings, and recommendations remain illustrative prototype data. Records other than user accounts and login sessions are held in backend memory and reset when the backend restarts. Do not enter real or sensitive information.

## Existing prototype behavior

- Sample scans return predefined JSON results; image uploads accept JPG/JPEG/PNG up to 10 MB and do not run AI inference.
- Buyers can browse listings, save materials, send seller enquiries, and manage requests. Sellers can create, edit, and delete their own listings and respond to enquiries and open requests.
- The material matcher filters by material and unit, prioritizes same-city listings, and identifies partial quantity coverage.
- The language selector supports English, Hindi, and Marathi. The selected language and saved listing IDs remain in browser local storage.

## Tests

```powershell
npm test
npm run build
```

Run backend authentication tests with:

```powershell
cd backend
python -m unittest discover -s tests
```

## Deploy prototype (Vercel + Render)

This prototype keeps SQLite for accounts/sessions and in-memory data for demo listings, assessments, enquiries, and requests.

### 1. Backend on Render

Use the included `render.yaml` Blueprint or create a Web Service manually with:

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/api/health`

Required environment variables on Render:

- `APP_ENV=production`
- `JWT_SECRET_KEY=<unique random secret, at least 32 bytes>` (auto-generated when using `render.yaml`)
- `AUTH_COOKIE_SECURE=true` (defaults to `true` when `APP_ENV=production`)
- `CORS_ORIGINS=https://<your-vercel-domain>.vercel.app` (comma-separated if multiple origins are needed)
- Optional: `AUTH_DATABASE_PATH=/path/to/persistent/auth.sqlite3` (if you attach a Render persistent disk; without one, SQLite accounts and sessions reset on redeploy/restart)

### 2. Frontend on Vercel

1. Replace `https://YOUR-RENDER-BACKEND.onrender.com` in `vercel.json` with your deployed Render backend URL (no trailing slash).
2. Deploy the repo root on Vercel with the default Vite settings (`npm run build`, output directory `dist`).
3. `vercel.json` proxies `/api/*` to Render before the SPA catch-all rewrite, keeping frontend and API requests on the same origin so `HttpOnly`, `SameSite=Lax`, `Secure` session cookies work without cross-site cookie issues.
4. Set `CORS_ORIGINS` on Render to your final Vercel URL (and redeploy Render if updated).
