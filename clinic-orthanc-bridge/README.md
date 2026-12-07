# Clinic PC Auto-Bridge: Hitachi CT DICOM → Hostinger Storage → Live Vercel App

Run this lightweight background bridge on the **Clinic PC** (same LAN as your Hitachi CT Scanner & Local Orthanc server) so CT scans upload **automatically** to your Hostinger shared hosting and appear immediately in your live Vercel app (`https://rahatctscanandimagingservices.vercel.app`) — **zero manual import required**.

```text
Hitachi CT Scanner (Clinic LAN)
   │  DICOM C-STORE (TCP :4242, automatic)
   ▼
Local Orthanc Server (Clinic PC :8042)
   │  Polls completed studies every 10s
   ▼
clinic-orthanc-bridge/bridge.mjs  (runs on Clinic PC, zero npm install needed)
   ├── 1. Requests signed upload URL from https://rahatctscanandimagingservices.vercel.app
   ├── 2. Uploads PNG previews + raw .dcm slices directly to
   │      https://alive-bisque-vulture-93.hostingersite.com/uploads/upload.php
   └── 3. Registers study & auto-matches Patient Order in Hostinger MySQL
          (triggers 15-day sliding window cleanup automatically!)
```

## Quick Setup (3 Minutes on the Clinic PC)
1. Install **Node.js 18+** (or 20+) and **Orthanc for Windows** on the Clinic PC wired to the Hitachi CT Scanner LAN.
2. Copy the `clinic-orthanc-bridge/` folder onto that Clinic PC (no `npm install` needed).
3. Copy `bridge.env.example` to `bridge.env` and verify:
   - `VERCEL_APP_URL=https://rahatctscanandimagingservices.vercel.app`
   - `BRIDGE_SECRET` matches `HOSTINGER_STORAGE_SECRET` in Vercel & Hostinger `config.php`.
   - `ORTHANC_URL`, `ORTHANC_USERNAME`, `ORTHANC_PASSWORD` match your local `orthanc.json`.
4. Double-click **`start-bridge.bat`** (or run `node bridge.mjs`).
5. *(Recommended for 24/7 auto-start)*: Add `start-bridge.bat` to **Windows Task Scheduler** → Trigger: **At startup**, so it starts automatically whenever the Clinic PC reboots.

## How Patient Auto-Matching Works
When the technician enters the scan on the Hitachi CT console using the **Accession Number** (`ACC-...`) or **Patient ID** (`PAT-...`) from the Patient Registration Slip, the bridge automatically links the CT study to the exact patient order, marks the scan **`Scan Completed`**, and makes it immediately available to Technicians, Radiologists, and Referring Doctors on `https://rahatctscanandimagingservices.vercel.app`.
