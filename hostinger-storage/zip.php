<?php
/**
 * Server-side ZIP creation directly on Hostinger disk (so large CT studies are zipped
 * inside Hostinger without passing megabytes through Vercel serverless functions).
 */
require_once __DIR__ . '/_auth.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
}

$params = verify_signed_request(['action']);
if ($params['action'] !== 'zip') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

if (!class_exists('ZipArchive')) {
    json_response(['ok' => false, 'message' => 'PHP ZipArchive extension is not enabled on Hostinger.'], 500);
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody ?: '{}', true);
if (!is_array($body)) {
    json_response(['ok' => false, 'message' => 'Invalid JSON payload.'], 400);
}

$archiveRel = sanitize_relative_path((string)($body['archive_rel_path'] ?? ''));
if (!preg_match('#^archives/\d{4}-\d{2}-\d{2}/[a-zA-Z0-9._-]+\.zip$#', $archiveRel)) {
    json_response(['ok' => false, 'message' => 'Invalid archive destination path.'], 400);
}

$archiveFull = resolve_inside_root($archiveRel);
$archiveDir = dirname($archiveFull);
if (!is_dir($archiveDir) && !@mkdir($archiveDir, 0750, true)) {
    json_response(['ok' => false, 'message' => 'Failed to create archive date folder.'], 500);
}

$zip = new ZipArchive();
if ($zip->open($archiveFull, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    json_response(['ok' => false, 'message' => 'Unable to create ZIP archive on Hostinger.'], 500);
}

if (isset($body['manifest'])) {
    $zip->addFromString('study_manifest.json', json_encode($body['manifest'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

$files = is_array($body['files'] ?? null) ? $body['files'] : [];
$added = 0;
foreach ($files as $f) {
    $rel = sanitize_relative_path((string)($f['file_path'] ?? ''));
    $orig = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string)($f['original_name'] ?? basename($rel)));
    $full = resolve_inside_root($rel);
    if (is_file($full)) {
        $zip->addFile($full, 'images/' . $orig);
        $added += 1;
    }
}

$zip->close();
$size = @filesize($archiveFull) ?: 0;

json_response([
    'ok' => true,
    'archive_rel_path' => $archiveRel,
    'file_size' => $size,
    'file_count' => $added,
]);
