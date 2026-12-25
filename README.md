# BuildCycle prototype

An interactive React + Vite frontend backed by a small FastAPI service and stable JSON sample records. This is a demonstration only: uploads are validated but are never sent to an AI model, and all quantities, confidence values, listings, and recommendations are illustrative.

## Requirements

- Node.js 18 or newer
- Python 3.10 or newer

## Run locally on Windows

Open two terminals in the `buildcycle-prototype` folder.

**Terminal 1 — backend**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8001
```

The API health check is at `http://127.0.0.1:8001/api/health`.

**Terminal 2 — frontend**

```powershell
npm install
npm run dev
```

Open the local address printed by Vite (normally `http://127.0.0.1:5173`).

## Prototype behavior

- Sample scans always return their matching predefined JSON results.
- Image uploads accept JPG, JPEG, and PNG up to 10 MB, show a local preview, and return a demo-only upload receipt. No image inference occurs.
- Marketplace searches, category filters, listing details, and enquiry confirmation are interactive. Buyer and Seller modes share the same listings; seller-created demo listings can be managed and buyer enquiries can receive demo responses.
- Buyer and Seller modes have separate navigation and dashboards; listing details and the map remain shared, with actions appropriate to the active role. Buyer saved listing IDs and sent enquiry references are stored in browser local storage.
- The header language selector supports English, Hindi, and Marathi across the shared Buyer and Seller interface. The selected language is stored separately in browser local storage and remains active across routes, role changes, and refreshes. Hindi and Marathi use Devanagari digits for displayed numbers; IDs, API values, and user-entered enquiry/listing content remain unchanged.
- The selected role is stored in browser local storage. Seller mode is a UI-only demo, not account-based access control. Listings and enquiries created during a run are held in backend memory and are cleared when the backend restarts.
- Dashboard numbers are derived from the same JSON sample records returned by the API.

The frontend is separated into routes, reusable layout, and API services. The FastAPI route modules can later be extended with persistent storage and a real inference service.
