<?php
/**
 * Copy this file to config.php on your Hostinger account (NEVER commit config.php to Git).
 * Place this folder at e.g. public_html/dicom-storage/ and keep STORAGE_ROOT OUTSIDE public_html.
 */

return [
    // Must match HOSTINGER_STORAGE_SECRET in your Vercel Environment Variables (use 32+ random chars)
    'secret' => 'CHANGE_ME_TO_A_LONG_RANDOM_64_CHAR_SECRET',

    // Private storage directory OUTSIDE public_html so patient scans are NEVER directly browsable
    // Example on Hostinger: dirname(__DIR__, 2) . '/private_dicom_storage'
    'storage_root' => dirname(__DIR__, 2) . '/private_dicom_storage',

    // Allowed CORS origin (your live Vercel URL, e.g. 'https://your-app.vercel.app', or '*' for testing)
    'allowed_origin' => '*',

    // Clinic timezone for date-partitioned YYYY-MM-DD folders
    'timezone' => 'Asia/Karachi',
];
