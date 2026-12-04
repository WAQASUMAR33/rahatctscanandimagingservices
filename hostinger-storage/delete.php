<?php
/**
 * Signed deletion endpoint for the 15-Day Sliding Window cleanup algorithm.
 * Supports:
 *  - action=delete_date&date=YYYY-MM-DD  (deletes studies/YYYY-MM-DD and archives/YYYY-MM-DD)
 *  - action=delete_path&path=...         (deletes a single study folder or ZIP file)
 */
require_once __DIR__ . '/_auth.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
}

$params = verify_signed_request(['action']);
$action = (string)$params['action'];

if ($action === 'delete_date') {
    $date = (string)($params['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        json_response(['ok' => false, 'message' => 'Invalid date format (expected YYYY-MM-DD).'], 400);
    }

    $s1 = rrmdir_with_stats(resolve_inside_root("studies/{$date}"));
    $s2 = rrmdir_with_stats(resolve_inside_root("archives/{$date}"));

    json_response([
        'ok' => true,
        'date' => $date,
        'deleted_files' => $s1['files'] + $s2['files'],
        'freed_bytes' => $s1['bytes'] + $s2['bytes'],
    ]);
}

if ($action === 'delete_path') {
    $rel = sanitize_relative_path((string)($params['path'] ?? ''));
    if (!preg_match('#^(studies|archives)/#', $rel)) {
        json_response(['ok' => false, 'message' => 'Path must reside inside studies/ or archives/.'], 400);
    }
    $stats = rrmdir_with_stats(resolve_inside_root($rel));
    json_response([
        'ok' => true,
        'path' => $rel,
        'deleted_files' => $stats['files'],
        'freed_bytes' => $stats['bytes'],
    ]);
}

json_response(['ok' => false, 'message' => 'Unsupported delete action.'], 400);
