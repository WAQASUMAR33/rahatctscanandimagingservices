<?php
/**
 * Live per-date storage usage inspector for the Admin 15-Day Retention Dashboard.
 * Scans private_dicom_storage/studies/YYYY-MM-DD and archives/YYYY-MM-DD.
 */
require_once __DIR__ . '/_auth.php';

$params = verify_signed_request(['action']);
if ($params['action'] !== 'stats') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

$root = get_storage_root();
$buckets = [];
$totalBytes = 0;
$totalFiles = 0;

foreach (['studies', 'archives'] as $kind) {
    $dir = $root . DIRECTORY_SEPARATOR . $kind;
    if (!is_dir($dir)) {
        continue;
    }
    foreach (scandir($dir) as $entry) {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $entry)) {
            continue;
        }
        $sub = $dir . DIRECTORY_SEPARATOR . $entry;
        if (!is_dir($sub)) {
            continue;
        }
        $bytes = 0;
        $files = 0;
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($sub, FilesystemIterator::SKIP_DOTS));
        foreach ($it as $item) {
            if ($item->isFile()) {
                $bytes += $item->getSize();
                $files += 1;
            }
        }
        if (!isset($buckets[$entry])) {
            $buckets[$entry] = ['date' => $entry, 'bytes' => 0, 'files' => 0];
        }
        $buckets[$entry]['bytes'] += $bytes;
        $buckets[$entry]['files'] += $files;
        $totalBytes += $bytes;
        $totalFiles += $files;
    }
}

krsort($buckets);

json_response([
    'ok' => true,
    'total_bytes' => $totalBytes,
    'total_files' => $totalFiles,
    'buckets' => array_values($buckets),
]);
