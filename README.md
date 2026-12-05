# SortSmart AI

**SortSmart — Waste Classification Using Deep Learning** is an application-based computer vision project aligned with **SDG 12: Responsible Consumption and Production**.

The frontend is a premium responsive dashboard. It includes an image scanner, browser-local model prediction history, real-data analytics, a sorting guide, CSV export, and an explicit demo state. The FastAPI backend accepts uploaded images and runs inference with the included trained MobileNetV2 model. The source dataset is kept separate from the project download; the preparation steps below let you recreate its train, validation, and test split.

## Project structure

```text
sortsmart-ai/
├── frontend/       # Next.js, TypeScript, Tailwind, Recharts
└── backend/        # FastAPI, Keras inference, optional MongoDB metadata storage
    ├── data/       # Created by the dataset preparation script; not bundled
    ├── models/     # Trained model, class names, and held-out evaluation report
    ├── main.py
    └── train.py
```

## Start the website

Requirements: Node.js 20 or newer and npm.

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. Until the API is running, the header shows that the API is offline. After starting the API, the scanner uses the included trained model to classify uploaded images.

## Prepare the training dataset

The project uses **RealWaste** from the UCI Machine Learning Repository: 4,752 images captured in a landfill setting, licensed CC BY 4.0. The preparation script maps its original material labels into the app's three classes:

- **Recyclable:** Cardboard, Glass, Metal, Paper, Plastic
- **Organic:** Food Organics, Vegetation
- **General:** Miscellaneous Trash, Textile Trash

This is a project label mapping; it is not a local binning rule. Local collection rules vary. Download the archive from the [official UCI RealWaste page](https://archive.ics.uci.edu/dataset/908/realwaste), then prepare the stratified train, validation, and test folders:

```bash
cd backend
python prepare_realwaste.py --archive /path/to/realwaste.zip
```

The script uses a fixed seed and writes the mapping, split counts, dataset URL, license, and citation to `data/dataset_source.json`. The downloaded dataset is not included in this project archive. Keep the original dataset attribution in project reports and presentations:

> Single, S., Iranmanesh, S., & Raad, R. (2023). *RealWaste: A Novel Real-Life Data Set for Landfill Waste Classification Using Deep Learning*. Information, 14(12), 633. https://doi.org/10.3390/info14120633

The prepared folders look like this:

```text
backend/data/
├── train/
│   ├── general/
│   ├── organic/
│   └── recyclable/
├── validation/
│   ├── general/
│   ├── organic/
│   └── recyclable/
└── test/                 # optional, held out for final evaluation
    ├── general/
    ├── organic/
    └── recyclable/
```

Use a dataset whose license permits your intended use. Keep the test images separate from training and validation images. Check that the classes are balanced enough for a fair evaluation. The training script expects RGB item images and creates a MobileNetV2 transfer-learning classifier at 224×224 pixels.

Run training from the backend folder. On macOS, TensorFlow runs on CPU; training time depends on the computer.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python train.py --epochs 10 --batch-size 16
```

The first training run may need internet access to download MobileNetV2 ImageNet weights. It writes `models/sortsmart.keras`, `models/class_names.json`, and `models/evaluation.json`. The evaluation report includes held-out accuracy, macro F1, per-class precision/recall/F1, and a confusion matrix. The About page reads these measured results from the API; it does not show invented accuracy values.

## Start the API

From the backend folder, install the dependencies if needed and start the API:

```bash
uvicorn main:app --reload --port 8000
```

The API endpoints are:

- `GET /health` — reports whether the model loaded and whether MongoDB is configured.
- `POST /api/predict` — accepts a multipart image field named `file` and optional `X-Client-ID` header; returns the class, confidence, probabilities, and disposal suggestion.
- `GET /api/analytics?client_id=...` — returns database counts for that browser ID when MongoDB is configured.
- `GET /docs` — local interactive API documentation.

The API validates the file type and size, decodes the image, converts it to RGB, resizes it, and holds the image only in memory for inference. It does not save uploaded image files.
Predictions below the configurable `CONFIDENCE_THRESHOLD` are returned with `uncertain: true`; confidence is the model's softmax score, not a guarantee of correctness.

## Optional MongoDB metadata storage

By default, the website keeps prediction history in the browser's local storage. The backend can optionally store prediction metadata (category, confidence, time, filename, and guidance) in MongoDB. It never stores the image bytes.

Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` to your database connection string. Keep connection strings private. Restart the API after editing environment settings.

Image-classification history uses a browser ID and is not per-user authenticated. The collection planner uses separate configured admin and dispatcher accounts for its management actions. Do not expose the student prototype publicly without reviewing its deployment security and service limits.

## Frontend settings

`frontend/.env.local` can set `NEXT_PUBLIC_API_BASE_URL`; it defaults to `http://localhost:8000`.

## Module 15: Smart Collection Planner

Open `/collection-planner` from the main navigation. The module includes bin monitoring, transparent priority scores, trend forecasts from timestamped readings, schedule previews, collection-task management, vehicles, collection centres, report export, and a map. The current local workspace uses a persistent SQLite simulator with **SIMULATED DEMO DATA** labels and example coordinates near Berlin. It does not represent installed bins, live IoT readings, vehicle GPS, or real collection records.

### Live database and authorized accounts

The collection API uses MongoDB when `MONGODB_URI` is configured. It stores bins, vehicles, collection centres, route plans, and collection tasks in separate `collection_*` collections in the configured database. Without MongoDB, the module stores only labelled demo records in `backend/var/collection.sqlite3`. The SQLite workspace is ignored by Git and excluded from the project ZIP.

Copy `backend/.env.example` to `backend/.env`. Set `COLLECTION_JWT_SECRET` to a random secret and configure an administrator account. Generate a password hash from the backend folder:

```bash
python create_collection_password.py
```

Copy the printed hash into `COLLECTION_ADMIN_PASSWORD_HASH` and set `COLLECTION_ADMIN_USERNAME`. A dispatcher account can be configured with `COLLECTION_DISPATCHER_USERNAME` and a second hash. Never commit `backend/.env`. Passwords are PBKDF2-hashed; successful logins receive short-lived bearer tokens stored in the current browser session. Live records require authentication. Only admins can register bins, vehicles, and collection centres; admins and dispatchers can create routes/schedules and update task assignments.

For live sensor data, configure `COLLECTION_IOT_INGEST_TOKEN` and send device readings to `POST /api/collection/bins/{bin_id}/readings` with the configured shared `X-IOT-Token`. The endpoint is disabled without a token and rejects readings in simulator mode. It records the sensor ID, timestamp, fill percentage, and source. It does not infer or invent a device location.

### Maps and route estimates

The map uses OpenStreetMap raster tiles with visible attribution. Tile requests are opt-in for the current view; enabling them shares the viewed map area and zoom with the tile provider. Road routes use the configurable OSRM-compatible `OSRM_BASE_URL` service. Before each route request, the planner requires the user to confirm that the selected bin, vehicle-start, and collection-centre coordinates may be sent to that routing host. The returned route geometry, distance, and travel-time estimate are saved only when the road service returns them. The shared OSRM demo host is for project evaluation, not a service guarantee; use an organization-hosted OSRM endpoint for deployment. If the service is unavailable, the planner explains the failure and leaves distance/time blank.

Vehicle coordinates are manually configured start points, not live GPS. The collection planner makes no claim about traffic conditions. Use the configured route profile's returned time as an estimate.

### Priority, predictions, and schedules

Priority combines current fill, projected overflow risk, and recorded collection intervals. The score and reasons are shown for each bin. Fill forecasts use a transparent linear trend over timestamped history, with the reading count, time span, sources, and trend-fit confidence shown in the page. It is **not a separately trained AI model**; bins with too little history show no projection. Simulated samples remain marked as simulated in priorities, forecasts, reports, tasks, and route plans.

Daily, weekly, and priority-based schedule recommendations are previews. An authorized user can create pending tasks from a preview. The planner avoids creating duplicate open tasks for a bin. Assignments are checked against 90% of vehicle volume capacity, including tasks/routes already reserved to the vehicle. Collection status transitions are validated by the API.

### API routes

- `GET /api/collection/config`, `/bins`, `/vehicles`, `/centres`, `/collections`, `/routes`, `/analytics`, and `/schedule/recommendations`
- `POST /api/collection/auth/login` — configured admin/dispatcher authentication
- `POST /api/collection/bins`, `/vehicles`, `/centres` — admin-only registration
- `POST /api/collection/routes/plan` — dispatcher route optimization; requires explicit coordinate consent
- `POST /api/collection/schedule/generate` and `PATCH /api/collection/collections/{id}` — dispatcher task actions
- `POST /api/collection/bins/{id}/readings` — token-protected IoT ingestion
- `GET /api/collection/reports` — report data used by the downloadable CSV

### Planner tests

From the backend folder with the project virtual environment active:

```bash
pip install -r requirements-dev.txt
python -m pytest -q tests/test_collection_planner.py
```

The tests cover road-matrix stop ordering, route-response handling, vehicle safety capacity, priority levels, fill-history forecasts, scheduling cadences, auth primitives, module summary calculations, and report/recycler approval flows.

## Modules 16–25 and Command Center

The main navigation opens the Command Center, which links to each workspace:

| Route | What it shows | Current data boundary |
| --- | --- | --- |
| `/digital-twin` | Orbitable Three.js view of planner bins, vehicles, centres, and saved route geometry | Buildings and road grid are schematic. Vehicle coordinates are configured starts, not GPS. SQLite assets say simulated. |
| `/value-recovery` | Completed collection volume by broad classifier category and CSV report | Volume is not recovered mass. No material weights or verified local market price source is configured, so kilograms and value remain blank. |
| `/quality-inspector` | Image upload to the same trained three-category classifier, confidence, and sorting guidance | Contamination, mixed-material, and segregation-quality detection are not trained or evaluated. |
| `/recycle-connect` | Search of admin-approved recycler profiles and enquiry submission | No recycler is seeded as real. Admins can add pending listings; only approved listings become public. |
| `/carbon-intelligence` | Monthly/yearly completed collection counts and volumes, with downloadable summaries | No CO₂e number is calculated until measured recovered mass and a verified regional factor with source are configured. |
| `/waste-forecasting` | Historical completed collection records and forecast readiness | The project has an image classifier, not a trained time-series model. No forecast or confidence interval is fabricated. |
| `/qr-disposal` | QR generation for the three supported broad categories and camera scanning of SortSmart guide codes | QR destinations need to be reachable from the scanning device. Local rules still vary. |
| `/community-ecowatch` | Report submission, optional approximate location and photo evidence, and approved-report map | Location is requested only after consent and rounded before storage. Reports remain private until admin approval. Map tiles are opt-in. |
| `/ai-research-lab` | Saved held-out accuracy, macro F1, per-class precision/recall/F1, and confusion matrix | mAP is not applicable to this classifier; inference latency, Grad-CAM, and version history are not recorded. |
| `/eco-champion` | Sorting quiz, local learning points, and educational challenges | Points stay in the browser and do not verify real recycling activity. No shared leaderboard is configured. |
| `/command-center` | Classifier history, evaluation status, planner activity, approved reports, and module navigation | Scan counts are browser-local; planner counts follow the configured simulated/connected mode. Carbon and forecasting values stay unavailable without their sources/models. |

Recycler, enquiry, and community records use the existing collection store, so SQLite local mode is a clearly marked simulator and configured MongoDB mode uses the existing database backend. Community evidence images are stored under `backend/var/community-evidence/` and are available only to an authenticated administrator. Admin actions reuse the Collection Planner's configured admin token. Do not collect precise location unless a report submitter opts in; the UI rounds coordinates to 0.001 degrees before sending and the API rounds them again.

### Module API routes

- `GET /api/modules/recovery-summary`, `/carbon-summary`, and `/forecast-readiness` — read authorized collection records and report source readiness.
- `GET /api/modules/recyclers` — public, verified-only recycler search; `POST /api/modules/recyclers/enquiries` records an enquiry for an approved facility.
- `POST /api/modules/recyclers`, `PATCH /api/modules/recyclers/{id}`, and the `/admin` listing endpoints — administrator-only facility entry and review.
- `POST /api/modules/community/reports` — submit a report with optional image and opt-in approximate location; `GET /api/modules/community/reports` returns approved located reports only.
- `GET /api/modules/community/reports/admin`, `PATCH /api/modules/community/reports/{id}`, and `GET /api/modules/community/reports/{id}/evidence` — administrator review and protected evidence access.

Run the complete backend test set from the backend folder:

```bash
python -m pytest -q
```

## Important limits

- The RealWaste images are downloaded separately from UCI under CC BY 4.0; only the trained model and its evaluation report are included. Retain the dataset citation above.
- The example cards are labeled as illustrative and are not saved as AI predictions.
- Local analytics count model predictions. They do not measure whether an item was actually recycled or estimate carbon savings.
- Waste rules vary by location. Show local authority guidance for final disposal decisions.
- Image-classification history uses a browser ID; collection-management access uses the separately configured roles described above.


## Modules 26–30

The five additional workspaces are available from the left navigation and the Command Center:

| Route | Functionality | Data and access boundary |
| --- | --- | --- |
| `/voice-assistant` | Browser speech-to-text, text questions, and speech synthesis for common sorting guidance | Uses a small built-in English guidance set. Browser speech support and microphone permission vary; this is not a connected generative AI model. |
| `/municipality-portal` | Bin, collection-task, and community-report overview | Requires an existing admin or dispatcher login. Reads the same collection store as the Collection Planner. SQLite records are explicitly simulated. This is not a government network integration. |
| `/sorting-simulator` | Runs uploaded images through the existing `/api/predict` classifier and displays the three broad sorting lanes | Requires the trained model and FastAPI service. The conveyor is a visual simulation; the current model does not perform multi-object detection or control a physical robot. |
| `/certificate-generator` | Administrator-issued certificate records, unique IDs, QR verification, and browser print-to-PDF | Requires an admin login. The administrator must review evidence before issuing. The application records that approval; it does not independently verify recycling or environmental impact. |
| `/security-center` | Admin-only view of module audit events and session controls | Currently records certificate issuance events. It is not a full SIEM and does not yet capture failed logins, all collection actions, or infrastructure events. |

The Municipality Portal and Security Center use the existing Collection Planner bearer-token session in browser session storage. Configure `COLLECTION_JWT_SECRET`, `COLLECTION_ADMIN_USERNAME`, and `COLLECTION_ADMIN_PASSWORD_HASH` as described above. A dispatcher can view the municipality portal; only an administrator can issue certificates or read the audit log.

Certificate verification is public by unique certificate ID. Do not issue a certificate until the evidence has been reviewed by an authorized administrator. The QR code points to the current website origin and therefore requires a deployed/reachable URL for verification from another device.
