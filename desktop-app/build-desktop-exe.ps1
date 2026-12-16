<#
  Builds THREE ultra-lightweight native Windows .exe files for
  Rahat CT Scan & Imaging Services (https://rahatctscanandimagingservices.vercel.app/):
    1. desktop-app\RahatCTScan.exe               — Portable standalone desktop app
    2. desktop-app\RadiAntLauncher.exe           — 1-Click rahatradiant:// protocol helper (auto-downloads .dcm & opens RadiAnt Desktop)
    3. desktop-app\RahatCTScan-Desktop-Setup.exe — 1-Click Windows installer (Desktop + Start Menu + rahatradiant:// protocol)
#>

$ErrorActionPreference = 'Stop'

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$localLogoPath = Join-Path $appDir 'app-logo.png'
$logoUrl = 'https://rahatctscanandimagingservices.vercel.app/api/branding/logo'
$appUrl = 'https://rahatctscanandimagingservices.vercel.app/'
$icoPath = Join-Path $appDir 'rahat-ct.ico'
$portableExe = Join-Path $appDir 'RahatCTScan.exe'
$launcherExe = Join-Path $appDir 'RadiAntLauncher.exe'
$installerExe = Join-Path $appDir 'RahatCTScan-Desktop-Setup.exe'

$csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework64' -Recurse -Filter 'csc.exe' -ErrorAction SilentlyContinue | Select-Object -Last 1
if (-not $csc) {
    $csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework' -Recurse -Filter 'csc.exe' -ErrorAction SilentlyContinue | Select-Object -Last 1
}
if (-not $csc) { throw 'Could not locate Windows .NET csc.exe compiler.' }

Add-Type -AssemblyName System.Drawing

# =========================================================================
# 1. Load Custom App Logo (desktop-app\app-logo.png) & Build High-DPI .ico
# =========================================================================
if (Test-Path $localLogoPath) {
    Write-Host "Using custom installer logo: $localLogoPath" -ForegroundColor Cyan
    $logoBytes = [System.IO.File]::ReadAllBytes($localLogoPath)
} else {
    Write-Host "Fetching hospital logo from $logoUrl..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $wc = New-Object System.Net.WebClient
    $logoBytes = $wc.DownloadData($logoUrl)
    $wc.Dispose()
}

$srcStream = New-Object System.IO.MemoryStream(,$logoBytes)
$srcImg = [System.Drawing.Image]::FromStream($srcStream)

function New-SquarePngBytes([System.Drawing.Image]$img, [int]$size) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Black)

    $pad = [int][Math]::Max(1, [Math]::Round($size * 0.04))
    $maxDim = $size - ($pad * 2)
    $ratio = [Math]::Min($maxDim / $img.Width, $maxDim / $img.Height)
    $dw = [int][Math]::Round($img.Width * $ratio)
    $dh = [int][Math]::Round($img.Height * $ratio)
    $dx = [int][Math]::Round(($size - $dw) / 2)
    $dy = [int][Math]::Round(($size - $dh) / 2)

    $g.DrawImage($img, $dx, $dy, $dw, $dh)
    $g.Dispose()

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    $out = $ms.ToArray()
    $ms.Close()
    return ,$out
}

$bannerPngBytes = New-SquarePngBytes $srcImg 56
$bannerPngB64 = [Convert]::ToBase64String($bannerPngBytes)

$sizes = @(32, 48, 64, 128)
$pngFrames = New-Object System.Collections.ArrayList
foreach ($sz in $sizes) {
    $pngData = New-SquarePngBytes $srcImg $sz
    [void]$pngFrames.Add(@{ Size = $sz; Bytes = $pngData })
}
$srcImg.Dispose()
$srcStream.Dispose()

$icoStream = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($icoStream)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$pngFrames.Count)

$offset = 6 + (16 * $pngFrames.Count)
foreach ($frame in $pngFrames) {
    $sz = [int]$frame.Size
    [byte[]]$bytes = $frame.Bytes
    $bw.Write([Byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $bw.Write([Byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $bw.Write([Byte]0)
    $bw.Write([Byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$bytes.Length)
    $bw.Write([UInt32]$offset)
    $offset += $bytes.Length
}
foreach ($frame in $pngFrames) {
    [byte[]]$bytes = $frame.Bytes
    $bw.Write($bytes)
}
$bw.Flush()
[System.IO.File]::WriteAllBytes($icoPath, $icoStream.ToArray())
$bw.Close()
$icoStream.Close()
Write-Host "Generated custom app icon: $icoPath ($([math]::Round((Get-Item $icoPath).Length / 1024, 1)) KB)" -ForegroundColor Green

# =========================================================================
# 2. Compile Portable Standalone App: RahatCTScan.exe
# =========================================================================
$appCs = @"
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace RahatCTScanApp
{
    internal static class Program
    {
        private const string APP_URL = "$appUrl";

        [STAThread]
        private static void Main(string[] args)
        {
            string targetUrl = APP_URL;
            if (args != null && args.Length > 0 && !string.IsNullOrEmpty(args[0]) && args[0].StartsWith("http", StringComparison.OrdinalIgnoreCase))
            {
                targetUrl = args[0];
            }

            string profileDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RahatCTScanApp",
                "Profile"
            );
            try { Directory.CreateDirectory(profileDir); } catch { }

            string browserExe = FindChromiumBrowser();
            if (!string.IsNullOrEmpty(browserExe))
            {
                try
                {
                    string cliArgs = string.Format(
                        "--app=\"{0}\" --user-data-dir=\"{1}\" --start-maximized --no-first-run --disable-features=TranslateUI",
                        targetUrl,
                        profileDir
                    );
                    ProcessStartInfo psi = new ProcessStartInfo(browserExe, cliArgs);
                    psi.UseShellExecute = false;
                    Process.Start(psi);
                    return;
                }
                catch { }
            }

            try
            {
                Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Unable to launch Rahat CT Scan & Imaging Services.\n\n" + ex.Message,
                    "Rahat CT Scan Center",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }

        private static string FindChromiumBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pfx86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(pfx86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pfx86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf, @"BraveSoftware\Brave-Browser\Application\brave.exe")
            };

            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
            return null;
        }
    }
}
"@

$tempAppCs = Join-Path $env:TEMP "RahatCTScanApp_$(Get-Date -Format 'yyyyMMddHHmmss').cs"
[System.IO.File]::WriteAllText($tempAppCs, $appCs, [System.Text.Encoding]::UTF8)

try {
    & $csc.FullName `
        /nologo `
        /target:winexe `
        /optimize+ `
        /win32icon:$icoPath `
        /out:$portableExe `
        /reference:System.dll `
        /reference:System.Windows.Forms.dll `
        $tempAppCs
    if ($LASTEXITCODE -ne 0) { throw "Failed to compile RahatCTScan.exe" }
}
finally {
    if (Test-Path $tempAppCs) { Remove-Item $tempAppCs -Force -ErrorAction SilentlyContinue }
}
Write-Host "Built Portable App: $portableExe ($([math]::Round((Get-Item $portableExe).Length / 1024, 1)) KB)" -ForegroundColor Green

# =========================================================================
# 3. Compile 1-Click RadiAnt Desktop Launcher: RadiAntLauncher.exe
# =========================================================================
$launcherCs = @"
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RahatRadiAntLauncher
{
    public class SliceTask
    {
        public string Name;
        public long Size;
        public string Url;
    }

    public class LauncherForm : Form
    {
        private Label lblPatient;
        private Label lblStatus;
        private ProgressBar progressBar;
        private Button btnCancel;
        private WebClient activeClient;
        private volatile bool cancelled = false;

        private readonly string studyId;
        private readonly string patientName;
        private readonly string manifestUrl;
        private readonly string downloadUrl;
        private readonly string appDataDir;
        private readonly string cacheRoot;
        private readonly string studyDir;
        private readonly string completeMarkerPath;
        private readonly string zipTempPath;

        public LauncherForm(string studyId, string patientName, string manifestUrl, string downloadUrl)
        {
            this.studyId = Sanitize(studyId, "study");
            this.patientName = string.IsNullOrEmpty(patientName) ? ("Study #" + this.studyId) : patientName;
            this.manifestUrl = manifestUrl ?? "";
            this.downloadUrl = downloadUrl ?? "";

            appDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RahatCTScanApp"
            );
            cacheRoot = Path.Combine(appDataDir, "RadiAntCache");
            studyDir = Path.Combine(cacheRoot, "study_" + this.studyId);
            completeMarkerPath = Path.Combine(studyDir, ".radiant_complete");
            zipTempPath = Path.Combine(cacheRoot, "study_" + this.studyId + "_" + DateTime.Now.Ticks + ".zip");

            Text = "Opening Study in RadiAnt DICOM Viewer (v2.2)";
            Width = 480;
            Height = 212;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            Panel header = new Panel { Dock = DockStyle.Top, Height = 52, BackColor = Color.FromArgb(7, 54, 74) };
            Label lblTitle = new Label
            {
                Text = "RAHAT CT SCAN — RADIANT LAUNCHER v2.2",
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                Location = new Point(16, 15),
                AutoSize = true
            };
            header.Controls.Add(lblTitle);
            Controls.Add(header);

            lblPatient = new Label
            {
                Text = "Patient / Study: " + this.patientName,
                Location = new Point(16, 66),
                Width = 432,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42)
            };
            Controls.Add(lblPatient);

            lblStatus = new Label
            {
                Text = "Checking local cache & RadiAnt installation...",
                Location = new Point(16, 90),
                Width = 432,
                ForeColor = Color.FromArgb(71, 85, 105),
                Font = new Font("Segoe UI", 8.6f)
            };
            Controls.Add(lblStatus);

            progressBar = new ProgressBar
            {
                Location = new Point(16, 114),
                Width = 432,
                Height = 18,
                Style = ProgressBarStyle.Marquee
            };
            Controls.Add(progressBar);

            btnCancel = new Button
            {
                Text = "Cancel",
                Location = new Point(360, 142),
                Width = 88,
                Height = 26,
                FlatStyle = FlatStyle.Flat
            };
            btnCancel.Click += delegate
            {
                cancelled = true;
                try { if (activeClient != null) activeClient.CancelAsync(); } catch { }
                Close();
            };
            Controls.Add(btnCancel);

            Shown += delegate { BeginWorkflow(); };
        }

        private void SetStatus(string text, int percent)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<string, int>(SetStatus), text, percent); } catch { }
                return;
            }
            lblStatus.Text = text;
            if (percent < 0)
            {
                progressBar.Style = ProgressBarStyle.Marquee;
            }
            else
            {
                progressBar.Style = ProgressBarStyle.Continuous;
                progressBar.Value = Math.Max(0, Math.Min(100, percent));
            }
        }

        private void BeginWorkflow()
        {
            string radiantExe = FindOrPromptRadiAntExe();
            if (string.IsNullOrEmpty(radiantExe))
            {
                MessageBox.Show(
                    "RadiAnt DICOM Viewer was not found on this PC.\n\nPlease install RadiAnt DICOM Viewer first from https://www.radiantviewer.com/ or select RadiAntViewer.exe when prompted.",
                    "RadiAnt Not Found",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
                Close();
                return;
            }

            try { Directory.CreateDirectory(cacheRoot); } catch { }
            CleanupOldCache();

            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 16;
            ServicePointManager.Expect100Continue = false;

            // 1. Instant launch if already fully cached locally in RadiAntCache!
            if (File.Exists(completeMarkerPath) && Directory.Exists(studyDir) && Directory.GetFiles(studyDir, "*.dcm", SearchOption.TopDirectoryOnly).Length > 0)
            {
                try { Directory.SetLastWriteTime(studyDir, DateTime.Now); } catch { }
                SetStatus("Loaded from local cache — launching RadiAnt DICOM Viewer...", 100);
                LaunchRadiAnt(radiantExe, studyDir);
                Close();
                return;
            }

            // 2. If user already downloaded this study's ZIP to Downloads/Desktop, extract locally (ZERO internet download!)
            string localZip = FindLocalDownloadedStudyZip();
            if (!string.IsNullOrEmpty(localZip))
            {
                BeginExtractLocalZipAndLaunch(radiantExe, localZip);
                return;
            }

            if (!string.IsNullOrEmpty(manifestUrl))
            {
                BeginParallelManifestDownload(radiantExe);
                return;
            }

            if (!string.IsNullOrEmpty(downloadUrl))
            {
                BeginLegacyZipDownload(radiantExe);
                return;
            }

            MessageBox.Show("Missing study manifest or download URL in rahatradiant:// link.", "Invalid Link", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }

        private void BeginParallelManifestDownload(string radiantExe)
        {
            SetStatus("Fetching CT slice list from server...", -1);
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string json;
                    using (WebClient wc = new WebClient())
                    {
                        wc.Encoding = System.Text.Encoding.UTF8;
                        wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RahatCTScanLauncher/2.1");
                        json = wc.DownloadString(manifestUrl);
                    }

                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    ser.MaxJsonLength = 50 * 1024 * 1024;
                    Dictionary<string, object> root = ser.DeserializeObject(json) as Dictionary<string, object>;
                    if (root == null || !root.ContainsKey("files"))
                    {
                        throw new Exception("Server returned an empty study manifest.");
                    }

                    object[] rawFiles = root["files"] as object[];
                    if (rawFiles == null || rawFiles.Length == 0)
                    {
                        throw new Exception("No DICOM (.dcm) files found in this study.");
                    }

                    Directory.CreateDirectory(studyDir);

                    List<SliceTask> allTasks = new List<SliceTask>(rawFiles.Length);
                    long totalBytes = 0;
                    foreach (object item in rawFiles)
                    {
                        Dictionary<string, object> m = item as Dictionary<string, object>;
                        if (m == null) continue;
                        string name = m.ContainsKey("name") ? Convert.ToString(m["name"]) : "";
                        string url = m.ContainsKey("url") ? Convert.ToString(m["url"]) : "";
                        long sz = m.ContainsKey("size") && m["size"] != null ? Convert.ToInt64(m["size"]) : 0;
                        if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(url)) continue;
                        allTasks.Add(new SliceTask { Name = Path.GetFileName(name), Size = sz, Url = url });
                        totalBytes += sz;
                    }

                    int totalCount = allTasks.Count;
                    int doneCount = 0;
                    int failedCount = 0;
                    long doneBytes = 0;

                    ConcurrentQueue<SliceTask> queue = new ConcurrentQueue<SliceTask>();
                    foreach (SliceTask t in allTasks)
                    {
                        string destPath = Path.Combine(studyDir, t.Name);
                        if (File.Exists(destPath))
                        {
                            FileInfo fi = new FileInfo(destPath);
                            if (fi.Length > 0 && (t.Size <= 0 || fi.Length == t.Size))
                            {
                                doneCount++;
                                doneBytes += fi.Length;
                                continue;
                            }
                        }
                        queue.Enqueue(t);
                    }

                    if (queue.IsEmpty && doneCount > 0)
                    {
                        try { File.WriteAllText(completeMarkerPath, totalCount.ToString()); } catch { }
                        SetStatus("Loaded " + doneCount + " CT slices from cache — opening RadiAnt...", 100);
                        LaunchRadiAnt(radiantExe, studyDir);
                        try { Invoke(new Action(delegate { Close(); })); } catch { }
                        return;
                    }

                    int workerCount = Math.Min(6, Math.Max(1, queue.Count));
                    CountdownEvent cde = new CountdownEvent(workerCount);
                    long lastUiTick = 0;

                    Action updateUi = delegate
                    {
                        long nowTick = Environment.TickCount;
                        int curDone = Thread.VolatileRead(ref doneCount);
                        if (curDone < totalCount && Math.Abs(nowTick - Interlocked.Read(ref lastUiTick)) < 120) return;
                        Interlocked.Exchange(ref lastUiTick, nowTick);
                        long curBytes = Interlocked.Read(ref doneBytes);
                        int pct = totalCount > 0 ? (int)Math.Min(100, (curDone * 100L) / totalCount) : 0;
                        string msg = string.Format(
                            "Downloading CT slices: {0} / {1} ({2}%) · {3:F1} MB / {4:F1} MB",
                            curDone,
                            totalCount,
                            pct,
                            curBytes / 1048576.0,
                            Math.Max(totalBytes, curBytes) / 1048576.0
                        );
                        SetStatus(msg, pct);
                    };

                    updateUi();

                    for (int w = 0; w < workerCount; w++)
                    {
                        ThreadPool.QueueUserWorkItem(delegate
                        {
                            try
                            {
                                SliceTask task;
                                while (!cancelled && queue.TryDequeue(out task))
                                {
                                    string destPath = Path.Combine(studyDir, task.Name);
                                    string partPath = destPath + ".part";
                                    bool ok = false;

                                    for (int attempt = 1; attempt <= 3 && !cancelled && !ok; attempt++)
                                    {
                                        try
                                        {
                                            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(task.Url);
                                            req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RahatCTScanLauncher/2.1";
                                            req.Timeout = 45000;
                                            req.ReadWriteTimeout = 45000;
                                            req.KeepAlive = true;

                                            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                                            using (Stream rs = resp.GetResponseStream())
                                            using (FileStream fs = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536))
                                            {
                                                byte[] buf = new byte[65536];
                                                int read;
                                                while (!cancelled && (read = rs.Read(buf, 0, buf.Length)) > 0)
                                                {
                                                    fs.Write(buf, 0, read);
                                                }
                                            }

                                            if (cancelled)
                                            {
                                                TryDeleteFile(partPath);
                                                break;
                                            }

                                            if (File.Exists(destPath)) File.Delete(destPath);
                                            File.Move(partPath, destPath);
                                            long actualLen = new FileInfo(destPath).Length;
                                            Interlocked.Add(ref doneBytes, actualLen);
                                            Interlocked.Increment(ref doneCount);
                                            ok = true;
                                            updateUi();
                                        }
                                        catch
                                        {
                                            TryDeleteFile(partPath);
                                            if (attempt < 3 && !cancelled) Thread.Sleep(400 * attempt);
                                        }
                                    }

                                    if (!ok && !cancelled)
                                    {
                                        Interlocked.Increment(ref failedCount);
                                    }
                                }
                            }
                            finally
                            {
                                cde.Signal();
                            }
                        });
                    }

                    cde.Wait();

                    if (cancelled) return;

                    int finalDone = Thread.VolatileRead(ref doneCount);
                    int finalFailed = Thread.VolatileRead(ref failedCount);

                    if (finalDone == 0)
                    {
                        throw new Exception("Unable to download CT slices from storage. Please check your internet connection and try again.");
                    }

                    if (finalFailed == 0)
                    {
                        try { File.WriteAllText(completeMarkerPath, totalCount.ToString()); } catch { }
                    }

                    SetStatus("Opening " + finalDone + " CT slices in RadiAnt DICOM Viewer...", 100);
                    LaunchRadiAnt(radiantExe, studyDir);
                    try { Invoke(new Action(delegate { Close(); })); } catch { }
                }
                catch (Exception ex)
                {
                    if (cancelled) return;
                    try
                    {
                        Invoke(new Action(delegate
                        {
                            MessageBox.Show("Failed to open CT study in RadiAnt:\n\n" + ex.Message, "RadiAnt Launcher Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            Close();
                        }));
                    }
                    catch { }
                }
            });
        }

        private void BeginLegacyZipDownload(string radiantExe)
        {
            activeClient = new WebClient();
            activeClient.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RahatCTScanLauncher/2.1");
            activeClient.DownloadProgressChanged += delegate(object s, DownloadProgressChangedEventArgs ev)
            {
                double recMb = ev.BytesReceived / 1048576.0;
                double totMb = ev.TotalBytesToReceive / 1048576.0;
                if (ev.TotalBytesToReceive > 0)
                {
                    SetStatus(string.Format("Downloading 16-bit CT slices... {0:F1} MB / {1:F1} MB ({2}%)", recMb, totMb, ev.ProgressPercentage), ev.ProgressPercentage);
                }
                else
                {
                    SetStatus(string.Format("Downloading 16-bit CT slices... {0:F1} MB", recMb), -1);
                }
            };
            activeClient.DownloadFileCompleted += delegate(object s, AsyncCompletedEventArgs ev)
            {
                if (cancelled || ev.Cancelled)
                {
                    TryDeleteFile(zipTempPath);
                    return;
                }
                if (ev.Error != null)
                {
                    TryDeleteFile(zipTempPath);
                    MessageBox.Show("Failed to download CT study:\n" + ev.Error.Message, "Download Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    Close();
                    return;
                }

                SetStatus("Extracting pure 16-bit .dcm slices for RadiAnt...", -1);
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        if (Directory.Exists(studyDir)) Directory.Delete(studyDir, true);
                        Directory.CreateDirectory(studyDir);

                        int extracted = 0;
                        using (ZipArchive archive = ZipFile.OpenRead(zipTempPath))
                        {
                            foreach (ZipArchiveEntry entry in archive.Entries)
                            {
                                if (string.IsNullOrEmpty(entry.Name)) continue;
                                if (entry.Name.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ||
                                    entry.Name.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) ||
                                    entry.Name.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                                {
                                    continue;
                                }
                                string safeName = Path.GetFileName(entry.Name);
                                string outFile = Path.Combine(studyDir, safeName);
                                entry.ExtractToFile(outFile, true);
                                extracted++;
                            }
                        }
                        TryDeleteFile(zipTempPath);

                        if (extracted == 0)
                        {
                            Invoke(new Action(delegate
                            {
                                MessageBox.Show("No DICOM (.dcm) files were found inside the study package.", "Empty Study", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                                Close();
                            }));
                            return;
                        }

                        try { File.WriteAllText(completeMarkerPath, extracted.ToString()); } catch { }
                        SetStatus("Opening " + extracted + " CT slices in RadiAnt DICOM Viewer...", 100);
                        LaunchRadiAnt(radiantExe, studyDir);
                        Invoke(new Action(delegate { Close(); }));
                    }
                    catch (Exception ex)
                    {
                        TryDeleteFile(zipTempPath);
                        Invoke(new Action(delegate
                        {
                            MessageBox.Show("Error preparing study for RadiAnt:\n" + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            Close();
                        }));
                    }
                });
            };

            SetStatus("Connecting to secure CT storage...", -1);
            activeClient.DownloadFileAsync(new Uri(downloadUrl), zipTempPath);
        }

        private void LaunchRadiAnt(string radiantExe, string folderPath)
        {
            string cleanFolder = folderPath.TrimEnd('\\', '/');
            // Open in a new RadiAnt window without closing previously opened studies (omit -cl)
            ProcessStartInfo psi = new ProcessStartInfo(radiantExe, "-d \"" + cleanFolder + "\"");
            psi.UseShellExecute = false;
            Process.Start(psi);
        }

        private string FindOrPromptRadiAntExe()
        {
            string savedPathFile = Path.Combine(appDataDir, "radiant-path.txt");
            if (File.Exists(savedPathFile))
            {
                string saved = File.ReadAllText(savedPathFile).Trim();
                if (File.Exists(saved)) return saved;
            }

            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pfx86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(pf, @"RadiAntViewer64bit\RadiAntViewer.exe"),
                Path.Combine(pfx86, @"RadiAntViewer32bit\RadiAntViewer.exe"),
                Path.Combine(pf, @"RadiAntViewer\RadiAntViewer.exe"),
                Path.Combine(pfx86, @"RadiAntViewer\RadiAntViewer.exe"),
                Path.Combine(local, @"Programs\RadiAntViewer64bit\RadiAntViewer.exe")
            };
            foreach (string c in candidates)
            {
                if (File.Exists(c)) return c;
            }

            // Check Windows Registry App Paths
            string[] regPaths = new string[]
            {
                @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\RadiAntViewer.exe",
                @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\RadiAntViewer.exe"
            };
            foreach (string rp in regPaths)
            {
                try
                {
                    using (RegistryKey k = Registry.LocalMachine.OpenSubKey(rp))
                    {
                        if (k != null)
                        {
                            string v = (k.GetValue("") ?? "").ToString().Trim('"');
                            if (File.Exists(v)) return v;
                        }
                    }
                }
                catch { }
            }

            // Prompt user once to locate RadiAntViewer.exe if installed in a custom directory
            using (OpenFileDialog ofd = new OpenFileDialog())
            {
                ofd.Title = "Locate RadiAntViewer.exe (saved automatically for future 1-click launches)";
                ofd.Filter = "RadiAnt DICOM Viewer (RadiAntViewer.exe)|RadiAntViewer.exe|Executable (*.exe)|*.exe";
                if (ofd.ShowDialog() == DialogResult.OK && File.Exists(ofd.FileName))
                {
                    try
                    {
                        Directory.CreateDirectory(appDataDir);
                        File.WriteAllText(savedPathFile, ofd.FileName);
                    }
                    catch { }
                    return ofd.FileName;
                }
            }
            return null;
        }

        private string FindLocalDownloadedStudyZip()
        {
            try
            {
                if (string.IsNullOrEmpty(studyId)) return null;
                string pattern = "*_S" + studyId + "_DICOM*.zip";
                string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                string downloadsDir = Path.Combine(userProfile, "Downloads");
                string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string[] searchDirs = new string[] { downloadsDir, desktopDir };
                string bestMatch = null;
                DateTime bestTime = DateTime.MinValue;

                foreach (string dir in searchDirs)
                {
                    if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                    string[] matches = Directory.GetFiles(dir, pattern, SearchOption.TopDirectoryOnly);
                    foreach (string fp in matches)
                    {
                        FileInfo fi = new FileInfo(fp);
                        if (fi.Length > 1024 && fi.LastWriteTime > bestTime)
                        {
                            bestTime = fi.LastWriteTime;
                            bestMatch = fp;
                        }
                    }
                }
                return bestMatch;
            }
            catch
            {
                return null;
            }
        }

        private void BeginExtractLocalZipAndLaunch(string radiantExe, string localZipPath)
        {
            SetStatus("Found locally downloaded DICOM ZIP — extracting to local cache...", -1);
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    Directory.CreateDirectory(studyDir);
                    int extracted = 0;
                    using (ZipArchive archive = ZipFile.OpenRead(localZipPath))
                    {
                        int totalEntries = archive.Entries.Count;
                        int idx = 0;
                        foreach (ZipArchiveEntry entry in archive.Entries)
                        {
                            if (cancelled) return;
                            idx++;
                            if (string.IsNullOrEmpty(entry.Name)) continue;
                            if (!entry.Name.EndsWith(".dcm", StringComparison.OrdinalIgnoreCase)) continue;
                            string safeName = Path.GetFileName(entry.Name);
                            string outFile = Path.Combine(studyDir, safeName);
                            entry.ExtractToFile(outFile, true);
                            extracted++;
                            if (totalEntries > 0 && (extracted % 25 == 0 || idx == totalEntries))
                            {
                                int pct = Math.Min(99, (idx * 100) / totalEntries);
                                SetStatus("Preparing local DICOM cache (" + extracted + " slices)...", pct);
                            }
                        }
                    }

                    if (extracted > 0)
                    {
                        try { File.WriteAllText(completeMarkerPath, extracted.ToString()); } catch { }
                        try { Directory.SetLastWriteTime(studyDir, DateTime.Now); } catch { }
                        SetStatus("Ready (" + extracted + " slices from local machine) — opening RadiAnt...", 100);
                        LaunchRadiAnt(radiantExe, studyDir);
                        try { Invoke(new Action(delegate { Close(); })); } catch { }
                        return;
                    }
                }
                catch { }

                // Fallback to online parallel manifest download if local ZIP was incomplete/corrupted
                try
                {
                    Invoke(new Action(delegate
                    {
                        if (!string.IsNullOrEmpty(manifestUrl))
                        {
                            BeginParallelManifestDownload(radiantExe);
                        }
                        else if (!string.IsNullOrEmpty(downloadUrl))
                        {
                            BeginLegacyZipDownload(radiantExe);
                        }
                        else
                        {
                            Close();
                        }
                    }));
                }
                catch { }
            });
        }

        private void CleanupOldCache()
        {
            try
            {
                if (!Directory.Exists(cacheRoot)) return;
                DateTime cutoff = DateTime.Now.AddDays(-30);
                foreach (string dir in Directory.GetDirectories(cacheRoot))
                {
                    if (string.Equals(dir, studyDir, StringComparison.OrdinalIgnoreCase)) continue;
                    if (Directory.GetLastWriteTime(dir) < cutoff)
                    {
                        try { Directory.Delete(dir, true); } catch { }
                    }
                }
            }
            catch { }
        }

        private static void TryDeleteFile(string p)
        {
            try { if (File.Exists(p)) File.Delete(p); } catch { }
        }

        private static string Sanitize(string val, string fallback)
        {
            if (string.IsNullOrEmpty(val)) return fallback;
            char[] arr = val.ToCharArray();
            System.Text.StringBuilder sb = new System.Text.StringBuilder();
            foreach (char c in arr)
            {
                if (char.IsLetterOrDigit(c) || c == '_' || c == '-') sb.Append(c);
            }
            return sb.Length > 0 ? sb.ToString() : fallback;
        }

        private static Dictionary<string, string> ParseQuery(string uriStr)
        {
            Dictionary<string, string> dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            int qIdx = uriStr.IndexOf('?');
            if (qIdx < 0 || qIdx + 1 >= uriStr.Length) return dict;
            string qs = uriStr.Substring(qIdx + 1);
            foreach (string pair in qs.Split('&'))
            {
                if (string.IsNullOrEmpty(pair)) continue;
                int eq = pair.IndexOf('=');
                if (eq > 0)
                {
                    string k = Uri.UnescapeDataString(pair.Substring(0, eq).Replace('+', ' '));
                    string v = Uri.UnescapeDataString(pair.Substring(eq + 1).Replace('+', ' '));
                    dict[k] = v;
                }
            }
            return dict;
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (args == null || args.Length == 0 || string.IsNullOrEmpty(args[0]))
            {
                MessageBox.Show(
                    "Rahat CT RadiAnt Launcher is installed and ready.\n\nClick 'Open in RadiAnt' inside the Rahat CT Scan DICOM Viewer to open any CT study directly in RadiAnt DICOM Viewer Desktop.",
                    "Rahat CT RadiAnt Launcher",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
                return;
            }

            Dictionary<string, string> q = ParseQuery(args[0]);
            string study = q.ContainsKey("study") ? q["study"] : "study";
            string patient = q.ContainsKey("patient") ? q["patient"] : "";
            string manifest = q.ContainsKey("manifest") ? q["manifest"] : "";
            string url = q.ContainsKey("url") ? q["url"] : "";

            Application.Run(new LauncherForm(study, patient, manifest, url));
        }
    }
}
"@

$tempLauncherCs = Join-Path $env:TEMP "RadiAntLauncher_$(Get-Date -Format 'yyyyMMddHHmmss').cs"
[System.IO.File]::WriteAllText($tempLauncherCs, $launcherCs, [System.Text.Encoding]::UTF8)

try {
    & $csc.FullName `
        /nologo `
        /target:winexe `
        /optimize+ `
        /win32icon:$icoPath `
        /out:$launcherExe `
        /reference:System.dll `
        /reference:System.Drawing.dll `
        /reference:System.Windows.Forms.dll `
        /reference:System.IO.Compression.dll `
        /reference:System.IO.Compression.FileSystem.dll `
        /reference:System.Web.Extensions.dll `
        $tempLauncherCs
    if ($LASTEXITCODE -ne 0) { throw "Failed to compile RadiAntLauncher.exe" }
}
finally {
    if (Test-Path $tempLauncherCs) { Remove-Item $tempLauncherCs -Force -ErrorAction SilentlyContinue }
}
Write-Host "Built RadiAnt Launcher: $launcherExe ($([math]::Round((Get-Item $launcherExe).Length / 1024, 1)) KB)" -ForegroundColor Green

# =========================================================================
# 4. Compile Ultra-Lightweight 1-Click Installer: RahatCTScan-Desktop-Setup.exe
# =========================================================================
function Compress-FileToBase64([string]$filePath) {
    $bytes = [System.IO.File]::ReadAllBytes($filePath)
    $ms = New-Object System.IO.MemoryStream
    $gz = New-Object System.IO.Compression.GZipStream($ms, [System.IO.Compression.CompressionLevel]::Optimal)
    $gz.Write($bytes, 0, $bytes.Length)
    $gz.Close()
    $b64 = [Convert]::ToBase64String($ms.ToArray())
    $ms.Close()
    return $b64
}

$exeGzB64 = Compress-FileToBase64 $portableExe
$launcherGzB64 = Compress-FileToBase64 $launcherExe
$icoGzB64 = Compress-FileToBase64 $icoPath

$setupCs = @"
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RahatCTScanSetup
{
    public class SetupForm : Form
    {
        private CheckBox chkDesktop;
        private CheckBox chkStartMenu;
        private CheckBox chkRadiantProtocol;
        private CheckBox chkLaunchAfter;
        private Button btnInstall;
        private Button btnUninstall;
        private Label lblStatus;

        private const string APP_NAME = "Rahat CT Scan Center";
        private const string EXE_NAME = "RahatCTScan.exe";
        private const string LAUNCHER_NAME = "RadiAntLauncher.exe";
        private const string ICO_NAME = "rahat-ct.ico";
        private const string PROTOCOL_NAME = "rahatradiant";
        private const string EXE_GZ_B64 = "$exeGzB64";
        private const string LAUNCHER_GZ_B64 = "$launcherGzB64";
        private const string ICO_GZ_B64 = "$icoGzB64";
        private const string LOGO_PNG_B64 = "$bannerPngB64";

        private readonly string installDir;

        public SetupForm()
        {
            installDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RahatCTScanApp"
            );

            Text = "Rahat CT Scan & Imaging Services — Desktop App Setup v2.2";
            Width = 535;
            Height = 398;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            Panel header = new Panel { Dock = DockStyle.Top, Height = 76, BackColor = Color.FromArgb(7, 54, 74) };
            PictureBox picLogo = new PictureBox
            {
                Location = new Point(16, 12),
                Width = 52,
                Height = 52,
                SizeMode = PictureBoxSizeMode.Zoom,
                BackColor = Color.Black
            };
            try
            {
                byte[] imgBytes = Convert.FromBase64String(LOGO_PNG_B64);
                picLogo.Image = Image.FromStream(new MemoryStream(imgBytes));
            }
            catch { }

            Label lblTitle = new Label
            {
                Text = "RAHAT CT SCAN & IMAGING SERVICES",
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 12f, FontStyle.Bold),
                Location = new Point(80, 15),
                AutoSize = true
            };
            Label lblSub = new Label
            {
                Text = "Windows Desktop App + Multi-Window RadiAnt Launcher (v2.2)",
                ForeColor = Color.FromArgb(153, 246, 228),
                Font = new Font("Segoe UI", 8.6f),
                Location = new Point(80, 43),
                AutoSize = true
            };
            header.Controls.Add(picLogo);
            header.Controls.Add(lblTitle);
            header.Controls.Add(lblSub);
            Controls.Add(header);

            Label lblDesc = new Label
            {
                Text = "Installs the dedicated Rahat CT Scan desktop application and registers 1-click 'Open in RadiAnt' direct DICOM launching (no admin password required).",
                Location = new Point(20, 92),
                Width = 480,
                Height = 42,
                ForeColor = Color.FromArgb(51, 65, 85)
            };
            Controls.Add(lblDesc);

            Label lblLoc = new Label
            {
                Text = "Install Location: " + installDir,
                Location = new Point(20, 138),
                Width = 480,
                ForeColor = Color.FromArgb(11, 85, 116),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold)
            };
            Controls.Add(lblLoc);

            chkDesktop = new CheckBox
            {
                Text = "Create Desktop shortcut (Rahat CT Scan Center)",
                Checked = true,
                Location = new Point(22, 166),
                AutoSize = true
            };
            chkStartMenu = new CheckBox
            {
                Text = "Add to Windows Start Menu",
                Checked = true,
                Location = new Point(22, 192),
                AutoSize = true
            };
            chkRadiantProtocol = new CheckBox
            {
                Text = "Enable 1-Click 'Open in RadiAnt' direct DICOM launcher (rahatradiant://)",
                Checked = true,
                Location = new Point(22, 218),
                AutoSize = true
            };
            chkLaunchAfter = new CheckBox
            {
                Text = "Launch Rahat CT Scan Center immediately after install",
                Checked = true,
                Location = new Point(22, 244),
                AutoSize = true
            };
            Controls.Add(chkDesktop);
            Controls.Add(chkStartMenu);
            Controls.Add(chkRadiantProtocol);
            Controls.Add(chkLaunchAfter);

            lblStatus = new Label
            {
                Text = "Ready to install (no administrator password required).",
                Location = new Point(20, 278),
                Width = 480,
                ForeColor = Color.FromArgb(71, 85, 105),
                Font = new Font("Segoe UI", 8.5f)
            };
            Controls.Add(lblStatus);

            btnInstall = new Button
            {
                Text = "Install Desktop App",
                Location = new Point(20, 306),
                Width = 215,
                Height = 36,
                BackColor = Color.FromArgb(11, 85, 116),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat
            };
            btnInstall.FlatAppearance.BorderSize = 0;
            btnInstall.Click += OnInstallClick;
            Controls.Add(btnInstall);

            btnUninstall = new Button
            {
                Text = "Uninstall",
                Location = new Point(247, 306),
                Width = 112,
                Height = 36,
                ForeColor = Color.FromArgb(185, 28, 28),
                FlatStyle = FlatStyle.Flat
            };
            btnUninstall.Click += OnUninstallClick;
            Controls.Add(btnUninstall);

            Button btnClose = new Button
            {
                Text = "Close",
                Location = new Point(408, 306),
                Width = 92,
                Height = 36,
                FlatStyle = FlatStyle.Flat
            };
            btnClose.Click += delegate { Close(); };
            Controls.Add(btnClose);
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            try
            {
                btnInstall.Enabled = false;
                lblStatus.Text = "Installing Rahat CT Scan Center & RadiAnt Launcher...";
                Application.DoEvents();

                Directory.CreateDirectory(installDir);
                string exePath = Path.Combine(installDir, EXE_NAME);
                string launcherPath = Path.Combine(installDir, LAUNCHER_NAME);
                string icoPath = Path.Combine(installDir, ICO_NAME);

                // Stop any lingering older launcher process so RadiAntLauncher.exe overwrites cleanly
                try
                {
                    foreach (Process p in Process.GetProcessesByName("RadiAntLauncher"))
                    {
                        try { p.Kill(); p.WaitForExit(1500); } catch { }
                    }
                }
                catch { }

                File.WriteAllBytes(exePath, DecompressBase64(EXE_GZ_B64));
                File.WriteAllBytes(launcherPath, DecompressBase64(LAUNCHER_GZ_B64));
                File.WriteAllBytes(icoPath, DecompressBase64(ICO_GZ_B64));

                if (chkRadiantProtocol.Checked)
                {
                    RegisterProtocol(launcherPath, icoPath);
                }

                if (chkDesktop.Checked)
                {
                    string desktopLnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                        APP_NAME + ".lnk"
                    );
                    CreateShortcut(desktopLnk, exePath, installDir, icoPath);
                }

                if (chkStartMenu.Checked)
                {
                    string startLnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                        APP_NAME + ".lnk"
                    );
                    CreateShortcut(startLnk, exePath, installDir, icoPath);
                }

                lblStatus.ForeColor = Color.FromArgb(21, 128, 61);
                lblStatus.Text = "Installed successfully! Desktop App + 1-Click RadiAnt Launcher ready.";

                if (chkLaunchAfter.Checked)
                {
                    Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = installDir, UseShellExecute = true });
                }

                MessageBox.Show(
                    "Rahat CT Scan Center Desktop App & 1-Click RadiAnt Launcher are installed!\n\nYou can now click 'Open in RadiAnt' on any CT study to launch it directly in RadiAnt DICOM Viewer.",
                    "Installation Complete",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
                Close();
            }
            catch (Exception ex)
            {
                lblStatus.ForeColor = Color.FromArgb(185, 28, 28);
                lblStatus.Text = "Installation failed: " + ex.Message;
                MessageBox.Show("Installation failed:\n" + ex.Message, "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                btnInstall.Enabled = true;
            }
        }

        private void OnUninstallClick(object sender, EventArgs e)
        {
            if (MessageBox.Show("Remove Rahat CT Scan Center desktop app, RadiAnt launcher, and shortcuts?", "Confirm Uninstall", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            {
                return;
            }
            try
            {
                string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), APP_NAME + ".lnk");
                string startLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), APP_NAME + ".lnk");
                if (File.Exists(desktopLnk)) File.Delete(desktopLnk);
                if (File.Exists(startLnk)) File.Delete(startLnk);

                UnregisterProtocol();

                string[] files = new string[] { EXE_NAME, LAUNCHER_NAME, ICO_NAME };
                foreach (string f in files)
                {
                    string fp = Path.Combine(installDir, f);
                    if (File.Exists(fp)) File.Delete(fp);
                }

                lblStatus.ForeColor = Color.FromArgb(21, 128, 61);
                lblStatus.Text = "Uninstalled cleanly.";
                MessageBox.Show("Rahat CT Scan Center desktop app & RadiAnt launcher have been uninstalled.", "Uninstalled", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Uninstall error:\n" + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void RegisterProtocol(string launcherPath, string iconPath)
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + PROTOCOL_NAME))
            {
                key.SetValue("", "URL:Rahat CT RadiAnt DICOM Launcher");
                key.SetValue("URL Protocol", "");
                using (RegistryKey iconKey = key.CreateSubKey("DefaultIcon"))
                {
                    iconKey.SetValue("", "\"" + iconPath + "\",0");
                }
                using (RegistryKey cmdKey = key.CreateSubKey(@"shell\open\command"))
                {
                    cmdKey.SetValue("", "\"" + launcherPath + "\" \"%1\"");
                }
            }
        }

        private static void UnregisterProtocol()
        {
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\" + PROTOCOL_NAME, false);
            }
            catch { }
        }

        private static void CreateShortcut(string lnkPath, string targetPath, string workingDir, string iconPath)
        {
            string ps = string.Format(
                "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('{0}'); $s.TargetPath = '{1}'; $s.WorkingDirectory = '{2}'; $s.IconLocation = '{3},0'; $s.Description = 'Rahat CT Scan & Imaging Services'; $s.Save()",
                lnkPath.Replace("'", "''"),
                targetPath.Replace("'", "''"),
                workingDir.Replace("'", "''"),
                iconPath.Replace("'", "''")
            );
            ProcessStartInfo psi = new ProcessStartInfo("powershell.exe", "-NoProfile -Command \"" + ps + "\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            using (Process p = Process.Start(psi))
            {
                p.WaitForExit(8000);
            }
        }

        private static byte[] DecompressBase64(string b64)
        {
            byte[] compressed = Convert.FromBase64String(b64);
            using (MemoryStream input = new MemoryStream(compressed))
            using (GZipStream gz = new GZipStream(input, CompressionMode.Decompress))
            using (MemoryStream output = new MemoryStream())
            {
                gz.CopyTo(output);
                return output.ToArray();
            }
        }

        [STAThread]
        public static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
        }
    }
}
"@

$tempSetupCs = Join-Path $env:TEMP "RahatCTScanSetup_$(Get-Date -Format 'yyyyMMddHHmmss').cs"
[System.IO.File]::WriteAllText($tempSetupCs, $setupCs, [System.Text.Encoding]::UTF8)

try {
    & $csc.FullName `
        /nologo `
        /target:winexe `
        /optimize+ `
        /win32icon:$icoPath `
        /out:$installerExe `
        /reference:System.dll `
        /reference:System.Drawing.dll `
        /reference:System.Windows.Forms.dll `
        $tempSetupCs
    if ($LASTEXITCODE -ne 0) { throw "Failed to compile RahatCTScan-Desktop-Setup.exe" }
}
finally {
    if (Test-Path $tempSetupCs) { Remove-Item $tempSetupCs -Force -ErrorAction SilentlyContinue }
}

$pKb = [math]::Round((Get-Item $portableExe).Length / 1024, 1)
$lKb = [math]::Round((Get-Item $launcherExe).Length / 1024, 1)
$iKb = [math]::Round((Get-Item $installerExe).Length / 1024, 1)
Write-Host ""
Write-Host "ALL DONE!" -ForegroundColor Green
Write-Host "  1) Portable App    : $portableExe ($pKb KB)" -ForegroundColor Cyan
Write-Host "  2) RadiAnt Launcher: $launcherExe ($lKb KB)" -ForegroundColor Cyan
Write-Host "  3) Setup Installer : $installerExe ($iKb KB)" -ForegroundColor Cyan
