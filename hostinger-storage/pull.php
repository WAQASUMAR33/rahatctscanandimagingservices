<?php
/**
 * Signed server-to-server migration helper for Hostinger DICOM Storage.
 * Pulls files directly from a signed source URL into exact target relative paths
 * inside private_dicom_storage/ (100% resumable, skips existing files with matching size).
 */
require_once __DIR__ . '/_auth.php';

@set_time_limit(180);

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_response(['ok' => false, 'message' => 'Method not allowed.'], 405);
}

$params = verify_signed_request(['action']);
if ($params['action'] !== 'pull') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

$raw = file_get_contents('php://input');
$body = json_decode($raw ?: '{}', true);
$items = isset($body['items']) && is_array($body['items']) ? $body['items'] : [];
if (count($items) === 0 || count($items) > 40) {
    json_response(['ok' => false, 'message' => 'Expected 1 to 40 items in JSON body.'], 400);
}

$results = [];
$toFetch = [];

foreach ($items as $idx => $item) {
    $rel = sanitize_relative_path((string)($item['path'] ?? ''));
    $url = trim((string)($item['url'] ?? ''));
    $expectedSize = isset($item['size']) ? (int)$item['size'] : 0;

    if (!preg_match('#^(studies|archives)/\d{4}-\d{2}-\d{2}/[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+$#', $rel)) {
        $results[] = ['path' => $rel, 'ok' => false, 'error' => 'Invalid target path'];
        continue;
    }
    if (!preg_match('#^https://#i', $url)) {
        $results[] = ['path' => $rel, 'ok' => false, 'error' => 'Only HTTPS source URLs allowed'];
        continue;
    }

    $destFull = resolve_inside_root($rel);
    $destDir = dirname($destFull);
    if (!is_dir($destDir) && !@mkdir($destDir, 0750, true)) {
        $results[] = ['path' => $rel, 'ok' => false, 'error' => 'Failed to create directory'];
        continue;
    }

    if (is_file($destFull) && $expectedSize > 0 && @filesize($destFull) === $expectedSize) {
        $results[] = ['path' => $rel, 'ok' => true, 'skipped' => true, 'size' => $expectedSize];
        continue;
    }

    $toFetch[] = ['rel' => $rel, 'url' => $url, 'dest' => $destFull];
}

if (count($toFetch) > 0) {
    if (function_exists('curl_multi_init')) {
        $mh = curl_multi_init();
        $handles = [];
        foreach ($toFetch as $i => $job) {
            $tmpDest = $job['dest'] . '.part';
            $fp = @fopen($tmpDest, 'wb');
            if (!$fp) {
                $results[] = ['path' => $job['rel'], 'ok' => false, 'error' => 'Cannot open target file'];
                continue;
            }
            $ch = curl_init($job['url']);
            curl_setopt_array($ch, [
                CURLOPT_FILE => $fp,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_TIMEOUT => 90,
                CURLOPT_CONNECTTIMEOUT => 15,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_USERAGENT => 'RahatCTScan-StorageMigrator/1.0',
            ]);
            curl_multi_add_handle($mh, $ch);
            $handles[$i] = ['ch' => $ch, 'fp' => $fp, 'tmp' => $tmpDest, 'job' => $job];
        }

        $running = null;
        do {
            $status = curl_multi_exec($mh, $running);
            if ($running) {
                curl_multi_select($mh, 1.0);
            }
        } while ($running > 0 && $status === CURLM_OK);

        foreach ($handles as $h) {
            $httpCode = (int)curl_getinfo($h['ch'], CURLINFO_HTTP_CODE);
            $curlErr = curl_error($h['ch']);
            curl_multi_remove_handle($mh, $h['ch']);
            curl_close($h['ch']);
            fclose($h['fp']);

            if ($curlErr === '' && $httpCode >= 200 && $httpCode < 300 && is_file($h['tmp']) && filesize($h['tmp']) > 0) {
                @rename($h['tmp'], $h['job']['dest']);
                $results[] = ['path' => $h['job']['rel'], 'ok' => true, 'size' => (int)@filesize($h['job']['dest'])];
            } else {
                @unlink($h['tmp']);
                $results[] = ['path' => $h['job']['rel'], 'ok' => false, 'http' => $httpCode, 'error' => $curlErr ?: "HTTP {$httpCode}"];
            }
        }
        curl_multi_close($mh);
    } else {
        foreach ($toFetch as $job) {
            $data = @file_get_contents($job['url']);
            if ($data !== false && strlen($data) > 0) {
                @file_put_contents($job['dest'], $data);
                $results[] = ['path' => $job['rel'], 'ok' => true, 'size' => strlen($data)];
            } else {
                $results[] = ['path' => $job['rel'], 'ok' => false, 'error' => 'Download failed'];
            }
        }
    }
}

$failed = array_values(array_filter($results, fn($r) => empty($r['ok'])));
json_response([
    'ok' => count($failed) === 0,
    'total' => count($results),
    'succeeded' => count($results) - count($failed),
    'failed' => count($failed),
    'errors' => array_slice($failed, 0, 10),
], count($failed) === 0 ? 200 : 207);
