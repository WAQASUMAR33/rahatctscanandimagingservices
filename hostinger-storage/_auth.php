<?php
/**
 * Shared HMAC-SHA256 authentication, CORS, and safe path utilities for Hostinger DICOM Storage Bridge.
 */

$configPath = __DIR__ . '/config.php';
if (!file_exists($configPath)) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['ok' => false, 'message' => 'Missing config.php. Copy config.example.php to config.php on Hostinger.']);
    exit;
}

$CONFIG = require $configPath;
date_default_timezone_set($CONFIG['timezone'] ?? 'Asia/Karachi');

// CORS headers (needed for direct browser uploads/downloads from Vercel app)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = $CONFIG['allowed_origin'] ?? '*';
if ($allowed === '*' && $origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
} else {
    header('Access-Control-Allow-Origin: ' . $allowed);
}
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function json_response(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data);
    exit;
}

/**
 * Verifies HMAC-SHA256 signature over sorted query parameters (excluding `sig`).
 */
function verify_signed_request(array $requiredKeys = []): array {
    global $CONFIG;
    $secret = (string)($CONFIG['secret'] ?? '');
    if ($secret === '' || $secret === 'CHANGE_ME_TO_A_LONG_RANDOM_64_CHAR_SECRET') {
        json_response(['ok' => false, 'message' => 'Storage secret is not configured in config.php.'], 500);
    }

    $params = $_GET;
    $sig = (string)($params['sig'] ?? '');
    $exp = (int)($params['exp'] ?? 0);
    if ($sig === '' || $exp <= 0) {
        json_response(['ok' => false, 'message' => 'Missing signed authorization parameters.'], 401);
    }
    if (time() > $exp) {
        json_response(['ok' => false, 'message' => 'Signed storage token has expired.'], 401);
    }

    unset($params['sig']);
    ksort($params);
    $parts = [];
    foreach ($params as $k => $v) {
        $parts[] = $k . '=' . $v;
    }
    $canonical = implode('&', $parts);
    $expected = hash_hmac('sha256', $canonical, $secret);
    if (!hash_equals($expected, $sig)) {
        json_response(['ok' => false, 'message' => 'Invalid storage signature.'], 403);
    }

    foreach ($requiredKeys as $rk) {
        if (!isset($params[$rk]) || $params[$rk] === '') {
            json_response(['ok' => false, 'message' => "Missing required parameter: {$rk}"], 400);
        }
    }

    return $params;
}

function get_storage_root(): string {
    global $CONFIG;
    $root = rtrim((string)($CONFIG['storage_root'] ?? ''), '/\\');
    if ($root !== '') {
        if (!@is_dir($root)) {
            @mkdir($root, 0750, true);
        }
        $real = @realpath($root);
        if ($real !== false && @is_writable($real)) {
            return $real;
        }
    }

    // Automatic fallback if Hostinger open_basedir restricts writing outside public_html
    $fallback = __DIR__ . DIRECTORY_SEPARATOR . '_private_data';
    if (!is_dir($fallback)) {
        @mkdir($fallback, 0750, true);
    }
    $ht = $fallback . DIRECTORY_SEPARATOR . '.htaccess';
    if (!file_exists($ht)) {
        @file_put_contents($ht, "Require all denied\nOptions -Indexes\n");
    }
    $realFallback = realpath($fallback);
    if ($realFallback === false) {
        json_response(['ok' => false, 'message' => 'Unable to access storage_root directory.'], 500);
    }
    return $realFallback;
}

function sanitize_relative_path(string $rel): string {
    $rel = str_replace('\\', '/', trim($rel));
    $rel = ltrim($rel, '/');
    if ($rel === '' || strpos($rel, '..') !== false || strpos($rel, "\0") !== false) {
        json_response(['ok' => false, 'message' => 'Invalid relative storage path.'], 400);
    }
    return $rel;
}

function resolve_inside_root(string $relPath): string {
    $root = get_storage_root();
    $clean = sanitize_relative_path($relPath);
    return $root . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $clean);
}

function rrmdir_with_stats(string $dir): array {
    $bytes = 0;
    $files = 0;
    if (!file_exists($dir)) {
        return ['bytes' => 0, 'files' => 0];
    }
    if (is_file($dir) || is_link($dir)) {
        $sz = @filesize($dir) ?: 0;
        @unlink($dir);
        return ['bytes' => $sz, 'files' => 1];
    }
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($it as $item) {
        if ($item->isDir()) {
            @rmdir($item->getPathname());
        } else {
            $bytes += $item->getSize();
            $files += 1;
            @unlink($item->getPathname());
        }
    }
    @rmdir($dir);
    return ['bytes' => $bytes, 'files' => $files];
}
