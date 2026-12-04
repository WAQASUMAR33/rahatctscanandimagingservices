<?php
/**
 * Signed-token file streaming endpoint for DICOM images & ZIP archives stored privately on Hostinger.
 * Only serves files when presented with a valid, unexpired HMAC signature issued by the Next.js RBAC API.
 */
require_once __DIR__ . '/_auth.php';

$params = verify_signed_request(['action', 'path']);
if ($params['action'] !== 'download') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

$relPath = sanitize_relative_path($params['path']);
$fullPath = resolve_inside_root($relPath);
$root = get_storage_root();
$realFile = realpath($fullPath);

if ($realFile === false || strpos($realFile, $root) !== 0 || !is_file($realFile)) {
    json_response(['ok' => false, 'message' => 'File not found or purged under 15-day retention policy.'], 404);
}

$mime = (string)($params['mime'] ?? '');
if ($mime === '' && function_exists('mime_content_type')) {
    $mime = (string)(@mime_content_type($realFile) ?: 'application/octet-stream');
}
if ($mime === '') {
    $mime = 'application/octet-stream';
}

$downloadName = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string)($params['filename'] ?? basename($realFile)));
$disposition = (($params['inline'] ?? '1') === '0') ? 'attachment' : 'inline';

header('Content-Type: ' . $mime);
header('Content-Length: ' . (string)filesize($realFile));
header('Content-Disposition: ' . $disposition . '; filename="' . $downloadName . '"');
header('Cache-Control: private, max-age=300');
header('X-Content-Type-Options: nosniff');

if (ob_get_level()) {
    ob_end_clean();
}
readfile($realFile);
exit;
