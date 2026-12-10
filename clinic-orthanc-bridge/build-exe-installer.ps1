<#
  Builds a super-lightweight (~25-35 KB) native Windows GUI .exe installer for
  Rahat CT Scan Center — Direct DICOM Auto-Bridge v2.0 using Windows' built-in
  .NET C# compiler (csc.exe) with GZip-compressed embedded files.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\clinic-orthanc-bridge\build-exe-installer.ps1
#>

$ErrorActionPreference = 'Stop'

$bridgeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$outputExe = Join-Path $bridgeDir 'RahatCTBridge-Setup.exe'

$csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework64' -Recurse -Filter 'csc.exe' -ErrorAction SilentlyContinue | Select-Object -Last 1
if (-not $csc) {
    $csc = Get-ChildItem 'C:\Windows\Microsoft.NET\Framework' -Recurse -Filter 'csc.exe' -ErrorAction SilentlyContinue | Select-Object -Last 1
}
if (-not $csc) {
    throw 'Could not locate Windows .NET csc.exe compiler.'
}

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

$filesToEmbed = @(
    @{ Name = 'bridge.mjs'; Path = (Join-Path $bridgeDir 'bridge.mjs'); Required = $true },
    @{ Name = 'run-hidden.vbs'; Path = (Join-Path $bridgeDir 'run-hidden.vbs'); Required = $true },
    @{ Name = 'start-bridge.bat'; Path = (Join-Path $bridgeDir 'start-bridge.bat'); Required = $true },
    @{ Name = 'install-background-bridge.bat'; Path = (Join-Path $bridgeDir 'install-background-bridge.bat'); Required = $true },
    @{ Name = 'uninstall-background-bridge.bat'; Path = (Join-Path $bridgeDir 'uninstall-background-bridge.bat'); Required = $true },
    @{ Name = 'bridge.env.example'; Path = (Join-Path $bridgeDir 'bridge.env.example'); Required = $true }
)

$embeddedEntries = New-Object System.Collections.Generic.List[string]
foreach ($f in $filesToEmbed) {
    if (-not (Test-Path $f.Path)) {
        if ($f.Required) { throw "Required file missing: $($f.Path)" }
        continue
    }
    $b64 = Compress-FileToBase64 $f.Path
    $embeddedEntries.Add("            { `"$($f.Name)`", `"$b64`" },")
}

# Embed local bridge.env as default for fresh workstations (never overwrites an existing workstation bridge.env)
$localEnvPath = Join-Path $bridgeDir 'bridge.env'
$defaultEnvB64 = ''
if (Test-Path $localEnvPath) {
    $defaultEnvB64 = Compress-FileToBase64 $localEnvPath
    Write-Host 'Embedding local bridge.env as default for new workstations (existing workstation bridge.env will be preserved).' -ForegroundColor Cyan
}

$entriesCode = $embeddedEntries -join "`r`n"

$csSource = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace RahatCTBridgeInstaller
{
    public class InstallerForm : Form
    {
        private TextBox txtPath;
        private Button btnBrowse;
        private Button btnInstall;
        private Button btnViewLog;
        private Button btnOpenPortal;
        private Button btnUninstall;
        private Label lblNodeStatus;
        private Label lblOrthancStatus;
        private Label lblBridgeStatus;
        private TextBox txtLog;

        private const string PORTAL_URL = "https://rahatctscanandimagingservices.vercel.app/technician/dicom-studies";
        private const string STARTUP_LNK_NAME = "RahatCT-AutoBridge.lnk";
        private const string DEFAULT_ENV_GZ_B64 = "$defaultEnvB64";

        private static readonly Dictionary<string, string> EmbeddedFiles = new Dictionary<string, string>
        {
$entriesCode
        };

        public InstallerForm()
        {
            Text = "Rahat CT Scan Center — DICOM Auto-Bridge v2.0 Installer";
            Width = 640;
            Height = 520;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            // Top Brand Header
            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 68;
            header.BackColor = Color.FromArgb(7, 54, 74);

            Label lblTitle = new Label();
            lblTitle.Text = "RAHAT CT SCAN & IMAGING SERVICES";
            lblTitle.ForeColor = Color.White;
            lblTitle.Font = new Font("Segoe UI", 12.5f, FontStyle.Bold);
            lblTitle.Location = new Point(18, 12);
            lblTitle.AutoSize = true;

            Label lblSub = new Label();
            lblSub.Text = "Hitachi CT -> Orthanc -> Hostinger Auto-Bridge v2.0 (Silent Background Service)";
            lblSub.ForeColor = Color.FromArgb(153, 246, 228);
            lblSub.Font = new Font("Segoe UI", 8.8f);
            lblSub.Location = new Point(18, 39);
            lblSub.AutoSize = true;

            header.Controls.Add(lblTitle);
            header.Controls.Add(lblSub);
            Controls.Add(header);

            // Install Folder Row
            Label lblDir = new Label();
            lblDir.Text = "Install / Update Folder (existing bridge.env & synced_studies.json are preserved):";
            lblDir.Location = new Point(18, 84);
            lblDir.AutoSize = true;
            lblDir.ForeColor = Color.FromArgb(30, 41, 59);
            Controls.Add(lblDir);

            txtPath = new TextBox();
            txtPath.Location = new Point(18, 108);
            txtPath.Width = 492;
            txtPath.Text = DetectDefaultFolder();
            Controls.Add(txtPath);

            btnBrowse = new Button();
            btnBrowse.Text = "Browse...";
            btnBrowse.Location = new Point(518, 106);
            btnBrowse.Width = 88;
            btnBrowse.Height = 27;
            btnBrowse.FlatStyle = FlatStyle.Flat;
            btnBrowse.Click += delegate
            {
                using (FolderBrowserDialog fbd = new FolderBrowserDialog())
                {
                    fbd.SelectedPath = Directory.Exists(txtPath.Text) ? txtPath.Text : @"C:\";
                    if (fbd.ShowDialog() == DialogResult.OK)
                    {
                        txtPath.Text = fbd.SelectedPath;
                    }
                }
            };
            Controls.Add(btnBrowse);

            // System Status Box
            GroupBox grpStatus = new GroupBox();
            grpStatus.Text = "Workstation Health Check";
            grpStatus.Location = new Point(18, 146);
            grpStatus.Width = 588;
            grpStatus.Height = 92;

            lblNodeStatus = new Label { Location = new Point(14, 22), Width = 560, Text = "Node.js: Checking..." };
            lblOrthancStatus = new Label { Location = new Point(14, 44), Width = 560, Text = "Local Orthanc (127.0.0.1:8042): Checking..." };
            lblBridgeStatus = new Label { Location = new Point(14, 66), Width = 560, Text = "Background Bridge Service: Checking..." };

            grpStatus.Controls.Add(lblNodeStatus);
            grpStatus.Controls.Add(lblOrthancStatus);
            grpStatus.Controls.Add(lblBridgeStatus);
            Controls.Add(grpStatus);

            // Primary Action Buttons
            btnInstall = new Button();
            btnInstall.Text = "Install / Update & Start Background Bridge";
            btnInstall.Location = new Point(18, 250);
            btnInstall.Width = 310;
            btnInstall.Height = 36;
            btnInstall.BackColor = Color.FromArgb(11, 85, 116);
            btnInstall.ForeColor = Color.White;
            btnInstall.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            btnInstall.FlatStyle = FlatStyle.Flat;
            btnInstall.FlatAppearance.BorderSize = 0;
            btnInstall.Click += OnInstallClick;
            Controls.Add(btnInstall);

            btnViewLog = new Button();
            btnViewLog.Text = "View bridge.log";
            btnViewLog.Location = new Point(338, 250);
            btnViewLog.Width = 126;
            btnViewLog.Height = 36;
            btnViewLog.FlatStyle = FlatStyle.Flat;
            btnViewLog.Click += OnViewLogClick;
            Controls.Add(btnViewLog);

            btnUninstall = new Button();
            btnUninstall.Text = "Stop / Uninstall";
            btnUninstall.Location = new Point(474, 250);
            btnUninstall.Width = 132;
            btnUninstall.Height = 36;
            btnUninstall.ForeColor = Color.FromArgb(185, 28, 28);
            btnUninstall.FlatStyle = FlatStyle.Flat;
            btnUninstall.Click += OnUninstallClick;
            Controls.Add(btnUninstall);

            // Activity Output Log
            txtLog = new TextBox();
            txtLog.Location = new Point(18, 298);
            txtLog.Width = 588;
            txtLog.Height = 132;
            txtLog.Multiline = true;
            txtLog.ReadOnly = true;
            txtLog.ScrollBars = ScrollBars.Vertical;
            txtLog.BackColor = Color.FromArgb(248, 250, 252);
            txtLog.Font = new Font("Consolas", 8.5f);
            Controls.Add(txtLog);

            // Bottom Utility Bar
            btnOpenPortal = new Button();
            btnOpenPortal.Text = "Open Live Upload Progress Portal";
            btnOpenPortal.Location = new Point(18, 440);
            btnOpenPortal.Width = 240;
            btnOpenPortal.Height = 30;
            btnOpenPortal.FlatStyle = FlatStyle.Flat;
            btnOpenPortal.Click += delegate
            {
                try { Process.Start(PORTAL_URL); } catch { }
            };
            Controls.Add(btnOpenPortal);

            Button btnClose = new Button();
            btnClose.Text = "Close";
            btnClose.Location = new Point(518, 440);
            btnClose.Width = 88;
            btnClose.Height = 30;
            btnClose.FlatStyle = FlatStyle.Flat;
            btnClose.Click += delegate { Close(); };
            Controls.Add(btnClose);

            Shown += delegate { RefreshHealthChecks(); };
        }

        private string DetectDefaultFolder()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            if (File.Exists(Path.Combine(exeDir, "bridge.env")) || File.Exists(Path.Combine(exeDir, "bridge.mjs")))
            {
                return exeDir;
            }
            string desktopBridge = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "clinic-orthanc-bridge");
            if (Directory.Exists(desktopBridge)) return desktopBridge;
            return @"C:\RahatCTBridge";
        }

        private void AppendLog(string msg)
        {
            if (InvokeRequired)
            {
                Invoke(new Action<string>(AppendLog), msg);
                return;
            }
            txtLog.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg + Environment.NewLine);
        }

        private void RefreshHealthChecks()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                string nodeVer = RunCapture("cmd.exe", "/c node -v");
                bool nodeOk = !string.IsNullOrEmpty(nodeVer) && nodeVer.Trim().StartsWith("v");

                bool orthancOk = false;
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:8042/system");
                    req.Timeout = 2500;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    {
                        orthancOk = ((int)resp.StatusCode >= 200 && (int)resp.StatusCode < 500);
                    }
                }
                catch (WebException wex)
                {
                    if (wex.Response != null) orthancOk = true; // 401 means Orthanc IS running!
                }
                catch { orthancOk = false; }

                string runningCheck = RunCapture(
                    "powershell.exe",
                    "-NoProfile -Command \"(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*bridge.mjs*' }).Count\""
                );
                int procCount = 0;
                int.TryParse((runningCheck ?? "").Trim(), out procCount);

                Invoke(new Action(delegate
                {
                    lblNodeStatus.Text = nodeOk
                        ? "Node.js: INSTALLED (" + nodeVer.Trim() + ")"
                        : "Node.js: NOT FOUND — Please install Node.js LTS from https://nodejs.org";
                    lblNodeStatus.ForeColor = nodeOk ? Color.FromArgb(21, 128, 61) : Color.FromArgb(185, 28, 28);

                    lblOrthancStatus.Text = orthancOk
                        ? "Local Orthanc (127.0.0.1:8042): ONLINE & REACHABLE"
                        : "Local Orthanc (127.0.0.1:8042): NOT REACHABLE (ensure Orthanc service is running)";
                    lblOrthancStatus.ForeColor = orthancOk ? Color.FromArgb(21, 128, 61) : Color.FromArgb(180, 83, 9);

                    lblBridgeStatus.Text = procCount > 0
                        ? "Background Bridge Service: RUNNING (" + procCount + " active background process)"
                        : "Background Bridge Service: STOPPED (click Install & Start below)";
                    lblBridgeStatus.ForeColor = procCount > 0 ? Color.FromArgb(21, 128, 61) : Color.FromArgb(71, 85, 105);
                }));
            });
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            string targetDir = txtPath.Text.Trim();
            if (string.IsNullOrEmpty(targetDir))
            {
                MessageBox.Show("Please select an installation folder.", "Folder Required", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            btnInstall.Enabled = false;
            AppendLog("Starting installation into: " + targetDir);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    // 1. Stop any running bridge.mjs processes cleanly
                    AppendLog("Stopping any running old bridge.mjs process...");
                    RunCapture(
                        "powershell.exe",
                        "-NoProfile -Command \"Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*bridge.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }\""
                    );
                    Thread.Sleep(500);

                    // 2. Create directory & extract updated v2.0 files
                    Directory.CreateDirectory(targetDir);
                    foreach (KeyValuePair<string, string> kv in EmbeddedFiles)
                    {
                        byte[] raw = DecompressBase64(kv.Value);
                        string dest = Path.Combine(targetDir, kv.Key);
                        File.WriteAllBytes(dest, raw);
                        AppendLog("Updated " + kv.Key + " (" + raw.Length + " bytes)");
                    }

                    // 3. Preserve existing bridge.env; write default bridge.env ONLY if missing
                    string envPath = Path.Combine(targetDir, "bridge.env");
                    if (File.Exists(envPath))
                    {
                        AppendLog("Kept existing workstation bridge.env untouched.");
                    }
                    else if (!string.IsNullOrEmpty(DEFAULT_ENV_GZ_B64))
                    {
                        byte[] envRaw = DecompressBase64(DEFAULT_ENV_GZ_B64);
                        File.WriteAllBytes(envPath, envRaw);
                        AppendLog("Created pre-configured bridge.env for this workstation.");
                    }
                    else
                    {
                        AppendLog("NOTE: Please copy bridge.env.example to bridge.env and enter BRIDGE_SECRET.");
                    }

                    // 4. Create Windows Startup shortcut for silent auto-start
                    string startupDir = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                    string lnkPath = Path.Combine(startupDir, STARTUP_LNK_NAME);
                    string vbsPath = Path.Combine(targetDir, "run-hidden.vbs");
                    string psShortcut = string.Format(
                        "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('{0}'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"{1}\"'; $s.WorkingDirectory = '{2}'; $s.Save()",
                        lnkPath.Replace("'", "''"),
                        vbsPath.Replace("'", "''"),
                        targetDir.Replace("'", "''")
                    );
                    RunCapture("powershell.exe", "-NoProfile -Command \"" + psShortcut + "\"");
                    AppendLog("Registered Windows Startup auto-launch shortcut.");

                    // 5. Launch silent background bridge right now
                    ProcessStartInfo psi = new ProcessStartInfo("wscript.exe", "\"" + vbsPath + "\"");
                    psi.WorkingDirectory = targetDir;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    Process.Start(psi);
                    Thread.Sleep(1200);

                    AppendLog("SUCCESS! Rahat CT Auto-Bridge v2.0 is running silently in the background.");
                    RefreshHealthChecks();

                    Invoke(new Action(delegate
                    {
                        MessageBox.Show(
                            "Installation Complete!\n\n" +
                            "Rahat CT Auto-Bridge v2.0 is now running silently in the background and will start automatically every time Windows boots.\n\n" +
                            "Folder: " + targetDir + "\n" +
                            "Live Log: " + Path.Combine(targetDir, "bridge.log"),
                            "Rahat CT Auto-Bridge Installed",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information
                        );
                    }));
                }
                catch (Exception ex)
                {
                    AppendLog("ERROR: " + ex.Message);
                    Invoke(new Action(delegate
                    {
                        MessageBox.Show("Installation failed:\n" + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
                finally
                {
                    Invoke(new Action(delegate { btnInstall.Enabled = true; }));
                }
            });
        }

        private void OnViewLogClick(object sender, EventArgs e)
        {
            string logPath = Path.Combine(txtPath.Text.Trim(), "bridge.log");
            if (!File.Exists(logPath))
            {
                MessageBox.Show("bridge.log has not been created yet at:\n" + logPath, "Log Not Found", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            try { Process.Start("notepad.exe", "\"" + logPath + "\""); } catch { }
        }

        private void OnUninstallClick(object sender, EventArgs e)
        {
            if (MessageBox.Show("Stop the background CT Auto-Bridge and remove Windows Startup auto-launch?", "Confirm Uninstall", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            {
                return;
            }
            try
            {
                string startupDir = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                string lnkPath = Path.Combine(startupDir, STARTUP_LNK_NAME);
                if (File.Exists(lnkPath)) File.Delete(lnkPath);
                RunCapture(
                    "powershell.exe",
                    "-NoProfile -Command \"Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*bridge.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }\""
                );
                AppendLog("Stopped background bridge and removed Windows Startup shortcut.");
                RefreshHealthChecks();
            }
            catch (Exception ex)
            {
                AppendLog("Uninstall error: " + ex.Message);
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

        private static string RunCapture(string fileName, string arguments)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(fileName, arguments);
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process p = Process.Start(psi))
                {
                    string outStr = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(10000);
                    return outStr;
                }
            }
            catch
            {
                return "";
            }
        }

        [STAThread]
        public static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm());
        }
    }
}
"@

$tempCs = Join-Path $env:TEMP "RahatCTBridgeInstaller_$(Get-Date -Format 'yyyyMMddHHmmss').cs"
[System.IO.File]::WriteAllText($tempCs, $csSource, [System.Text.Encoding]::UTF8)

try {
    Write-Host "Compiling lightweight native Windows GUI installer with $($csc.FullName)..." -ForegroundColor Cyan
    & $csc.FullName `
        /nologo `
        /target:winexe `
        /optimize+ `
        /out:$outputExe `
        /reference:System.dll `
        /reference:System.Drawing.dll `
        /reference:System.Windows.Forms.dll `
        $tempCs

    if ($LASTEXITCODE -ne 0) {
        throw "csc.exe compilation failed with exit code $LASTEXITCODE"
    }

    $info = Get-Item $outputExe
    $kb = [math]::Round($info.Length / 1024, 1)
    Write-Host "SUCCESS! Built $outputExe ($kb KB)" -ForegroundColor Green
}
finally {
    if (Test-Path $tempCs) { Remove-Item $tempCs -Force -ErrorAction SilentlyContinue }
}
