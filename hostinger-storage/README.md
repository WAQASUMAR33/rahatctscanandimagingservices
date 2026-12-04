# Hostinger Private DICOM Storage Bridge (15-Day Sliding Window)

Use this folder on your **Hostinger Shared / Cloud Web Hosting (hPanel)** account to store CT DICOM images and ZIP archives privately (outside `public_html`) while hosting your Next.js application on **Vercel**.

---

## 1. Upload to Hostinger File Manager
1. In Hostinger **hPanel → Files → File Manager**, open `public_html/`.
2. Create a folder named `dicom-storage` (or attach a subdomain like `storage.yourdomain.com`).
3. Upload all files from this `hostinger-storage/` folder into `public_html/dicom-storage/`.
4. Copy `config.example.php` to `config.php` and edit:
   - `secret`: Paste a long random 64-character secret string.
   - `storage_root`: Keep `dirname(__DIR__, 2) . '/private_dicom_storage'` so patient scans are saved **outside `public_html`** (never publicly accessible).
   - `allowed_origin`: Set to your Vercel app URL (e.g. `https://rahatctscan.vercel.app`).
5. In Hostinger **hPanel → Advanced → PHP Configuration → PHP Options**:
   - Set `upload_max_filesize` = `256M` (or `512M`)
   - Set `post_max_size` = `256M` (or `512M`)
   - Ensure the `zip` PHP extension is enabled.

## 2. Enable Remote MySQL on Hostinger
1. In Hostinger **hPanel → Databases → Remote MySQL**:
   - Select your database and add `%` (Any Host) so Vercel serverless functions can connect.
2. Copy your Hostinger MySQL Host, Database Name, Username, and Password.

## 3. Configure Vercel Environment Variables
In your Vercel Project → **Settings → Environment Variables**, add:

```env
DB_HOST=your-hostinger-mysql-host
DB_PORT=3306
DB_USER=u123456789_rahat
DB_PASSWORD=your-mysql-password
DB_NAME=u123456789_rahat
JWT_SECRET=your-long-jwt-secret

STORAGE_MODE=hostinger
HOSTINGER_STORAGE_URL=https://yourdomain.com/dicom-storage
HOSTINGER_STORAGE_SECRET=THE_EXACT_SAME_SECRET_FROM_CONFIG_PHP
CRON_SECRET=your-cron-secret-key
APP_TIMEZONE=Asia/Karachi
```

## 4. Enable Daily 15-Day Sliding Window Cron Job on Hostinger (Free)
In Hostinger **hPanel → Advanced → Cron Jobs**, add a **Custom** daily cron job at **00:05** (`5 0 * * *`):

```bash
curl -s -X POST -H "x-cron-secret: YOUR_CRON_SECRET" "https://your-vercel-app.vercel.app/api/dicom/storage/cleanup" > /dev/null 2>&1
```

### How the 15-Day Sliding Window Works
- Every day's DICOM studies and ZIPs are stored in date folders: `studies/YYYY-MM-DD/` and `archives/YYYY-MM-DD/`.
- **Days 1–15**: All 15 days are kept active (`Day 1 .. Day 15`).
- **Day 16 arrives**: `Day 1` files & ZIPs are automatically deleted from Hostinger; `Day 2 .. Day 16` are kept.
- **Day 17 arrives**: `Day 2` files & ZIPs are automatically deleted from Hostinger; `Day 3 .. Day 17` are kept.
- **40 GB Safety Cap**: If total active storage ever crosses 40 GB inside the 15-day window, the oldest day's files (never today's) are purged first to keep Hostinger under quota.
- **Patient Records & Reports Are Never Deleted**: Only heavy DICOM images/ZIPs are purged; patients, orders, receipts, financials, and finalized radiology reports stay permanently in MySQL.
