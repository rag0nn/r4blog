# r4blog — Encrypted Markdown Space (Cloud Run + Firestore)

Modern, mobile-responsive full-stack rebuild of **r4blog** ready for **Google Cloud Run Starter Tier (`.cloud.run`)**, **Cloud Firestore (Native Mode)**, and **Google Sign-In (Firebase Authentication)**.

## Features

- **Dual-Mode Firestore Store** ([`server/db.js`](server/db.js)) — Uses **Cloud Firestore Native Mode** (`@google-cloud/firestore`) automatically on Cloud Run or with `FIRESTORE_EMULATOR_HOST`, falling back seamlessly to a local Firestore-compatible vault (`data/local-firestore.json`) offline.
- **AES-256-GCM Encryption at Rest** ([`server/crypto.js`](server/crypto.js)) — Markdown bodies and revision snapshots are encrypted before reaching Firestore.
- **SHA-256 Hash-Chained Revisions with Privacy Guard** — Append-only revision history verified cryptographically; snapshot bodies are shown only to owners/admins while integrity proofs remain public.
- **Google Sign-In + One-Time Name Onboarding** — Firebase Auth Google popup when `VITE_FIREBASE_*` keys are configured, plus immutable display names (set once on signup).
- **Clean REST API (`/api/...`) + Personal API Keys + Pagination** — Create/revise/download `posts`, `notes`, `projects` with `?limit=&cursor=` pagination and SHA-256-hashed personal `r4_...` keys managed from your Profile page.
- **Manual Tags & Personal Constellation** — Tag entries (comma-separated, up to 8) to draw intentional links inside each user's personal Constellation graph (`/users/{username}/constellation`).
- **Level-1 Admin Backup & Restore** — Admin-only (`is_staff`) full-database & single-member `.json` exports (encrypted or decrypted, API keys excluded) plus [`scripts/restore-backup.mjs`](scripts/restore-backup.mjs).
- **Playful Touches** — Gravity Dial (`1.0g / 0.0g / -0.5g`) with 3 slow right-edge dots, procedural Web Audio (*Hearth Crackle*, undulating *Drizzle*, *Key Clicks*), Command Palette (`⌘K`), Zen Writer, 4 themes (`White`, `Reading`, `Colorful`, `Midnight`), and TR/EN bilingual UI.

## Run Locally

```bash
npm install
npm run build
npm start
```

Open `http://127.0.0.1:8080`.

## Deploy to `.cloud.run` (Starter Tier)

Inside an **Antigravity Remote Agent** connected to this branch (or locally once `gcloud` + `alpha` are installed and authenticated):

```bash
npm install
npm run build

CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy r4blog \
  --project=<PROJECT_ID> \
  --source . \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --region=<REGION> \
  --allow-unauthenticated \
  --max=1 \
  --no-cpu-boost \
  --quiet
```

### Important Environment Variables
- `CONTENT_ENCRYPTION_KEY`: Strong 64-hex-char AES-256-GCM key (**back this up separately — losing it makes encrypted data unrecoverable!**).
- `GOOGLE_CLOUD_PROJECT`: Your GCP/Starter Tier project ID (enables Cloud Firestore Native Mode).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`: Enables live **Google Sign-In**.

To make your own Google account an admin (`is_staff`), set `is_staff: true` on your user document in Firestore `users/{uid}`.
