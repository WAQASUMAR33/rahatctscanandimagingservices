<?php
/**
 * Safe Orphan / Incomplete Folder Cleanup Endpoint for Hostinger Private DICOM Storage.
 * Deletes study subfolders under studies/YYYY-MM-DD/ that are NOT in the active database `keep_paths`
 * list AND were last modified older than `min_age_minutes` (protecting in-progress uploads).
 */
require_once __DIR__ . '/_auth.php';

$params = verify_signed_request(['action']);
if ($params['action'] !== 'cleanup_orphans') {
    json_response(['ok' => false, 'message' => 'Invalid action.'], 400);
}

$rawBody = file_get_contents('php://input');
$payload = json_decode($rawBody ?: '{}', true);
if (!is_array($payload)) {
    json_response(['ok' => false, 'message' => 'Invalid JSON payload.'], 400);
}

$keepList = is_array($payload['keep_paths'] ?? null) ? $payload['keep_paths'] : [];
$minAgeMinutes = max(5, min(1440, (int)($payload['min_age_minutes'] ?? 20)));
$dryRun = !empty($payload['dry_run']);

$keepSet = [];
foreach ($keepList as $kp) {
    $norm = trim(str_replace('\\', '/', (string)$kp), '/');
    if ($norm !== '') {
        $keepSet[$norm] = true;
    }
}

$root = get_storage_root();
$studiesDir = $root . DIRECTORY_SEPARATOR . 'studies';
$cutoffTs = time() - ($minAgeMinutes * 60);

$deletedFolders = [];
$deletedFiles = 0;
$freedBytes = 0;
$skippedActiveCount = 0;

if (is_dir($studiesDir)) {
    foreach (scandir($studiesDir) as $dateBucket) {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateBucket)) {
            continue;
        }
        $datePath = $studiesDir . DIRECTORY_SEPARATOR . $dateBucket;
        if (!is_dir($datePath)) {
            continue;
        }
        foreach (scandir($datePath) as $studyFolder) {
            if ($studyFolder === '.' || $studyFolder === '..') {
                continue;
            }
            $fullFolder = $datePath . DIRECTORY_SEPARATOR . $studyFolder;
            if (!is_dir($fullFolder)) {
                continue;
            }

            $relPath = 'studies/' . $dateBucket . '/' . $studyFolder;
            if (isset($keepSet[$relPath])) {
                continue;
            }

            // Determine newest mtime inside folder to protect any active upload
            $newestMtime = @filemtime($fullFolder) ?: 0;
            $folderBytes = 0;
            $folderFiles = 0;
            $it = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator($fullFolder, FilesystemIterator::SKIP_DOTS)
            );
            foreach ($it as $item) {
                if ($item->isFile()) {
                    $mt = $item->getMTime();
                    if ($mt > $newestMtime) {
                        $newestMtime = $mt;
                    }
                    $folderBytes += $item->getSize();
                    $folderFiles += 1;
                }
            }

            if ($newestMtime > $cutoffTs) {
                $skippedActiveCount += 1;
                continue;
            }

            if (!$dryRun) {
                $stats = rrmdir_with_stats($fullFolder);
                $freedBytes += $stats['bytes'];
                $deletedFiles += $stats['files'];
                $deletedFolders[] = [
                    'path' => $relPath,
                    'files' => $stats['files'],
                    'bytes' => $stats['bytes'],
                ];
            } else {
                $freedBytes += $folderBytes;
                $deletedFiles += $folderFiles;
                $deletedFolders[] = [
                    'path' => $relPath,
                    'files' => $folderFiles,
                    'bytes' => $folderBytes,
                ];
            }
        }
    }
}

json_response([
    'ok' => true,
    'dry_run' => $dryRun,
    'min_age_minutes' => $minAgeMinutes,
    'deleted_folder_count' => count($deletedFolders),
    'deleted_files' => $deletedFiles,
    'freed_bytes' => $freedBytes,
    'skipped_recent_folders' => $skippedActiveCount,
    'folders' => $deletedFolders,
]);
