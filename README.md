# Rahat City Scan Center — Unified Next.js Full-Stack Application

A **single unified Next.js (App Router) full-stack project** combining the **React + Material UI** clinical frontend and all **MySQL-backed REST API Route Handlers** under one codebase (`src/app/` and `src/lib/`).

## Modules Included

- **Module A — Admin Test Management** (`/admin/tests`, `/api/tests/*`): Auto-generated Test IDs (`TST-0001`), standard fee management, Active/Inactive filtering, search, sorting by name/fee, pagination, safe delete validation (`409 TEST_IN_USE`), and immutable fee snapshots on historical patient bills.
- **Module B — Admin User Management & Dual-Layer RBAC** (`/admin/users`, `/api/users/*`, `/api/auth/*`): Complete user lifecycle for `Admin`, `Receptionist`, `Technician`, and `Radiologist`, bcrypt password hashing, live-DB active/role enforcement on every API request, audit logs, and 4 segregated role dashboards (44 routes total).
- **Module C — Hitachi CT Scan Machine (Japan) DICOM Integration** (`/admin/dicom`, `/api/dicom/*`): Dedicated Hitachi CT & Orthanc configuration, conformance/licensing compatibility guard, live TCP connectivity probe, live DICOM PS3.8 `A-ASSOCIATE-RQ` verification probe, live Orthanc status/sync, unmatched study matching, controlled manual image import, real ZIP archiving, Google Drive staging, DICOM viewer, and Radiology reporting.

## Quick Start

1. **Install dependencies** (single project):
   ```powershell
   npm install
   ```

2. **Configure MySQL** in `.env` (copied from `.env.example`, compatible with WAMP MySQL on port `3306`).

3. **Initialize MySQL database & seed default accounts/tests**:
   ```powershell
   npm run db:init
   ```

4. **Run the unified Next.js full-stack app (Frontend + Backend API on one port)**:
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000`.

5. **Production build & start**:
   ```powershell
   npm run build
   npm run start
   ```

## Seeded Role Accounts

| Role | Username | Password | Dashboard |
|---|---|---|---|
| Admin | `admin` | `Admin@123` | `/admin/dashboard` |
| Receptionist | `reception` | `Staff@123` | `/reception/dashboard` |
| Technician | `technician` | `Staff@123` | `/technician/dashboard` |
| Radiologist | `radiologist` | `Staff@123` | `/radiologist/dashboard` |
