<#
  Builds TWO ultra-lightweight native Windows .exe files for
  Rahat CT Scan & Imaging Services (https://rahatctscanandimagingservices.vercel.app/):
    1. desktop-app\RahatCTScan.exe               — Portable standalone desktop app
    2. desktop-app\RahatCTScan-Desktop-Setup.exe — 1-Click Windows installer (Desktop + Start Menu shortcuts)

  Uses the custom logo at desktop-app\app-logo.png for both the Windows .exe icon
  and the Setup Installer window banner.
#>

$ErrorActionPreference = 'Stop'

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$localLogoPath = Join-Path $appDir 'app-logo.png'
$logoUrl = 'https://rahatctscanandimagingservices.vercel.app/api/branding/logo'
$appUrl = 'https://rahatctscanandimagingservices.vercel.app/'
$icoPath = Join-Path $appDir 'rahat-ct.ico'
$portableExe = Join-Path $appDir 'RahatCTScan.exe'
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

# Build PNG-in-ICO containing 32px, 48px, 64px, and 128px frames + 56px banner PNG for Setup UI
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
$bw.Write([UInt16]0)                    # Reserved
$bw.Write([UInt16]1)                    # Type = Icon
$bw.Write([UInt16]$pngFrames.Count)     # Count

$offset = 6 + (16 * $pngFrames.Count)
foreach ($frame in $pngFrames) {
    $sz = [int]$frame.Size
    [byte[]]$bytes = $frame.Bytes
    $bw.Write([Byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $bw.Write([Byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $bw.Write([Byte]0)                  # Color count
    $bw.Write([Byte]0)                  # Reserved
    $bw.Write([UInt16]1)                # Planes
    $bw.Write([UInt16]32)               # BitCount
    $bw.Write([UInt32]$bytes.Length)    # BytesInRes
    $bw.Write([UInt32]$offset)          # ImageOffset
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
# 3. Compile Ultra-Lightweight 1-Click Installer: RahatCTScan-Desktop-Setup.exe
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
$icoGzB64 = Compress-FileToBase64 $icoPath

$setupCs = @"
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;

namespace RahatCTScanSetup
{
    public class SetupForm : Form
    {
        private CheckBox chkDesktop;
        private CheckBox chkStartMenu;
        private CheckBox chkLaunchAfter;
        private Button btnInstall;
        private Button btnUninstall;
        private Label lblStatus;

        private const string APP_NAME = "Rahat CT Scan Center";
        private const string EXE_NAME = "RahatCTScan.exe";
        private const string ICO_NAME = "rahat-ct.ico";
        private const string EXE_GZ_B64 = "$exeGzB64";
        private const string ICO_GZ_B64 = "$icoGzB64";
        private const string LOGO_PNG_B64 = "$bannerPngB64";

        private readonly string installDir;

        public SetupForm()
        {
            installDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RahatCTScanApp"
            );

            Text = "Rahat CT Scan & Imaging Services — Desktop App Setup";
            Width = 530;
            Height = 370;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9.5f);

            // Header Banner with Embedded App Logo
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
                Text = "Official Windows Desktop Application Setup (Lightweight Standalone App)",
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
                Text = "Installs the dedicated Rahat CT Scan desktop application for Reception, Technician, Radiologist, Doctor, and Admin portals (no browser address bar or clutter).",
                Location = new Point(20, 92),
                Width = 474,
                Height = 44,
                ForeColor = Color.FromArgb(51, 65, 85)
            };
            Controls.Add(lblDesc);

            Label lblLoc = new Label
            {
                Text = "Install Location: " + installDir,
                Location = new Point(20, 140),
                Width = 474,
                ForeColor = Color.FromArgb(11, 85, 116),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold)
            };
            Controls.Add(lblLoc);

            chkDesktop = new CheckBox
            {
                Text = "Create Desktop shortcut (Rahat CT Scan Center)",
                Checked = true,
                Location = new Point(22, 170),
                AutoSize = true
            };
            chkStartMenu = new CheckBox
            {
                Text = "Add to Windows Start Menu",
                Checked = true,
                Location = new Point(22, 196),
                AutoSize = true
            };
            chkLaunchAfter = new CheckBox
            {
                Text = "Launch Rahat CT Scan Center immediately after install",
                Checked = true,
                Location = new Point(22, 222),
                AutoSize = true
            };
            Controls.Add(chkDesktop);
            Controls.Add(chkStartMenu);
            Controls.Add(chkLaunchAfter);

            lblStatus = new Label
            {
                Text = "Ready to install (no administrator password required).",
                Location = new Point(20, 254),
                Width = 474,
                ForeColor = Color.FromArgb(71, 85, 105),
                Font = new Font("Segoe UI", 8.5f)
            };
            Controls.Add(lblStatus);

            btnInstall = new Button
            {
                Text = "Install Desktop App",
                Location = new Point(20, 282),
                Width = 210,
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
                Location = new Point(242, 282),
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
                Location = new Point(402, 282),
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
                lblStatus.Text = "Installing Rahat CT Scan Center...";
                Application.DoEvents();

                Directory.CreateDirectory(installDir);
                string exePath = Path.Combine(installDir, EXE_NAME);
                string icoPath = Path.Combine(installDir, ICO_NAME);

                File.WriteAllBytes(exePath, DecompressBase64(EXE_GZ_B64));
                File.WriteAllBytes(icoPath, DecompressBase64(ICO_GZ_B64));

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
                lblStatus.Text = "Installed successfully! Desktop & Start Menu shortcuts created.";

                if (chkLaunchAfter.Checked)
                {
                    Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = installDir, UseShellExecute = true });
                }

                MessageBox.Show(
                    "Rahat CT Scan & Imaging Services Desktop App has been installed!\n\nYou can launch it anytime from your Desktop or Start Menu.",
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
            if (MessageBox.Show("Remove Rahat CT Scan Center desktop app and its shortcuts?", "Confirm Uninstall", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            {
                return;
            }
            try
            {
                string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), APP_NAME + ".lnk");
                string startLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), APP_NAME + ".lnk");
                if (File.Exists(desktopLnk)) File.Delete(desktopLnk);
                if (File.Exists(startLnk)) File.Delete(startLnk);

                string exePath = Path.Combine(installDir, EXE_NAME);
                string icoPath = Path.Combine(installDir, ICO_NAME);
                if (File.Exists(exePath)) File.Delete(exePath);
                if (File.Exists(icoPath)) File.Delete(icoPath);

                lblStatus.ForeColor = Color.FromArgb(21, 128, 61);
                lblStatus.Text = "Uninstalled cleanly.";
                MessageBox.Show("Rahat CT Scan Center desktop app has been uninstalled.", "Uninstalled", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Uninstall error:\n" + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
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
$iKb = [math]::Round((Get-Item $installerExe).Length / 1024, 1)
Write-Host ""
Write-Host "ALL DONE!" -ForegroundColor Green
Write-Host "  1) Portable App  : $portableExe ($pKb KB)" -ForegroundColor Cyan
Write-Host "  2) Setup Installer: $installerExe ($iKb KB)" -ForegroundColor Cyan
