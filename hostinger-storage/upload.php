<?php
/**
 * Direct signed file upload endpoint for Hostinger Shared Hosting.
 * Receives single or batched DICOM/CT image files directly from the browser or clinic Orthanc bridge,
 * bypassing Vercel's 4.5 MB serverless request body limit.
 *
 * Files are stored date-partitioned inside private_dicom_storage/studies/YYYY-MM-DD/<folder>/
 */
require_once __DIR__ . '/_auth.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
}

$params = verify_signed_request(['action', 'folder']);
if ($params['action'] !== 'upload') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

$folderRel = sanitize_relative_path($params['folder']);
// Enforce folder stays under studies/YYYY-MM-DD/... or archives/YYYY-MM-DD/...
if (!preg_match('#^(studies|archives)/\d{4}-\d{2}-\d{2}(/[a-zA-Z0-9._-]+)?$#', $folderRel)) {
    json_response(['ok' => false, 'message' => 'Upload folder must be date-partitioned (studies/YYYY-MM-DD/<study>).'], 400);
}

$targetDir = resolve_inside_root($folderRel);
if (!is_dir($targetDir) && !@mkdir($targetDir, 0750, true)) {
    json_response(['ok' => false, 'message' => 'Failed to create storage directory on Hostinger.'], 500);
}

if (empty($_FILES['files'])) {
    json_response(['ok' => false, 'message' => 'No files uploaded (expected multipart field "files" or "files[]").'], 400);
}

$raw = $_FILES['files'];
$isMulti = is_array($raw['name']);
$count = $isMulti ? count($raw['name']) : 1;
$uploaded = [];

for ($i = 0; $i < $count; $i++) {
    $origName = $isMulti ? (string)$raw['name'][$i] : (string)$raw['name'];
    $tmpName = $isMulti ? (string)$raw['tmp_name'][$i] : (string)$raw['tmp_name'];
    $errCode = $isMulti ? (int)$raw['error'][$i] : (int)$raw['error'];
    $mimeType = $isMulti ? (string)$raw['type'][$i] : (string)$raw['type'];
    $size = $isMulti ? (int)$raw['size'][$i] : (int)$raw['size'];

    if ($errCode !== UPLOAD_ERR_OK || !is_uploaded_file($tmpName)) {
        json_response(['ok' => false, 'message' => "Upload error for file {$origName} (code {$errCode})."], 400);
    }

    $cleanName = preg_replace('/[^a-zA-Z0-9._-]/', '_', basename($origName));
    if ($cleanName === '' || $cleanName === '.' || $cleanName === '..') {
        $cleanName = 'slice_' . ($i + 1) . '.dcm';
    }
    $safeFileName = (string)round(microtime(true) * 1000) . '_' . $i . '_' . $cleanName;
    $destFull = $targetDir . DIRECTORY_SEPARATOR . $safeFileName;

    if (!@move_uploaded_file($tmpName, $destFull)) {
        json_response(['ok' => false, 'message' => "Failed to save uploaded file {$origName}."], 500);
    }

    $actualSize = @filesize($destFull) ?: $size;
    $uploaded[] = [
        'file_name' => $safeFileName,
        'original_name' => $origName,
        'file_path' => $folderRel . '/' . $safeFileName,
        'mime_type' => $mimeType ?: 'application/octet-stream',
        'file_size' => $actualSize,
    ];
}

json_response([
    'ok' => true,
    'folder' => $folderRel,
    'count' => count($uploaded),
    'files' => $uploaded,
]);
