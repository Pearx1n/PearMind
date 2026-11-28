$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$Version = (Get-Content (Join-Path $Root "VERSION") -Raw).Trim()
if (-not $Version) { throw "Missing VERSION file." }
Write-Host "=== Building PearMind (梨想) v$Version (Rust x86_64-pc-windows-gnu) ==="

$CargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$LlvmBin = Join-Path $env:USERPROFILE ".rustup\toolchains\stable-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnu\bin"
$GccLdBin = Join-Path $LlvmBin "gcc-ld"
$SelfContainedBin = Join-Path $LlvmBin "self-contained"
$env:PATH = "$CargoBin;$LlvmBin;$GccLdBin;$SelfContainedBin;$env:PATH"

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw "Rust cargo not found in $CargoBin. Please install rustup stable-x86_64-pc-windows-gnu."
}

$GnullvmLib = Join-Path $env:USERPROFILE ".rustup\toolchains\stable-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnullvm\lib\self-contained\crt2.o"
if (-not (Test-Path $GnullvmLib)) {
    Write-Host "Installing x86_64-pc-windows-gnullvm target and rust-mingw..."
    rustup target add x86_64-pc-windows-gnullvm
    rustup component add rust-mingw --target x86_64-pc-windows-gnullvm
}

$BuildDir = Join-Path $Root "build"
$PkgDir = Join-Path $BuildDir "packages\webview2"
$DistDir = Join-Path $Root "dist"
$AppOutDir = Join-Path $DistDir "PearMind-Win11-x64"
$HdIconDir = Join-Path $DistDir "PearMind-Icons-HD"
$PortableExe = Join-Path $DistDir "PearMind-Win11-Portable-v$Version-x64.exe"
$PortableZip = Join-Path $DistDir "PearMind-Win11-Portable-v$Version-x64.zip"
$SetupExe = Join-Path $DistDir "PearMind-Win11-Setup-v$Version-x64.exe"
$RuntimeStage = Join-Path $BuildDir "runtime-stage"
$RuntimeZip = Join-Path $BuildDir "runtime.zip"
$PayloadZip = Join-Path $BuildDir "payload.zip"

New-Item -ItemType Directory -Force -Path $BuildDir, $DistDir | Out-Null

# Clean previous dist files and old branded folders
Get-ChildItem $DistDir -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
foreach ($oldDir in @("MindSpace-Win11-x64", "Pearmin-Win11-x64")) {
    $p = Join-Path $DistDir $oldDir
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}

# 1. Ensure WebView2Loader.dll exists
$LoaderDll = Join-Path $PkgDir "runtimes\win-x64\native\WebView2Loader.dll"
if (-not (Test-Path $LoaderDll)) {
    Write-Host "[1/9] Downloading Microsoft.Web.WebView2 NuGet package..."
    $NupkgUrl = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg"
    $ZipTmp = Join-Path $BuildDir "packages\webview2.zip"
    New-Item -ItemType Directory -Force -Path (Split-Path $ZipTmp) | Out-Null
    Invoke-WebRequest -Uri $NupkgUrl -OutFile $ZipTmp -UseBasicParsing -TimeoutSec 60
    Expand-Archive -Path $ZipTmp -DestinationPath $PkgDir -Force
} else {
    Write-Host "[1/9] WebView2Loader.dll ready."
}

# 2. Generate tilted cartoon pear icon + HD study icons + editable SVG via pure-Rust icon-gen
Write-Host "[2/9] Generating PearMind.ico, 512px icon.png, and HD Icon Study Pack..."
$IcoPath = Join-Path $BuildDir "PearMind.ico"
$PngPath = Join-Path $Root "src\www\icon.png"
if (Test-Path $HdIconDir) { Remove-Item $HdIconDir -Recurse -Force }
cargo run --release -p icon-gen -- "$IcoPath" "$PngPath" "$HdIconDir"
if ($LASTEXITCODE -ne 0) { throw "icon-gen failed." }

foreach ($hdFile in @(
    "PearMind-Logo-2048x2048.png",
    "PearMind-Logo-1024x1024.png",
    "PearMind-Logo-512x512.png",
    "PearMind-Character-Transparent-2048x2048.png",
    "PearMind-Logo-Vector-Editable.svg"
)) {
    $fp = Join-Path $HdIconDir $hdFile
    if (-not (Test-Path $fp) -or (Get-Item $fp).Length -lt 1024) {
        throw "Missing or empty HD icon output: $fp"
    }
}

# 3. Package runtime.zip for self-contained PearMind.exe
Write-Host "[3/9] Bundling self-contained runtime.zip..."
if (Test-Path $RuntimeStage) { Remove-Item $RuntimeStage -Recurse -Force }
if (Test-Path $RuntimeZip) { Remove-Item $RuntimeZip -Force }
New-Item -ItemType Directory -Force -Path $RuntimeStage | Out-Null
Copy-Item $LoaderDll, $IcoPath -Destination $RuntimeStage -Force
Copy-Item (Join-Path $Root "src\www") -Destination (Join-Path $RuntimeStage "www") -Recurse -Force
Compress-Archive -Path "$RuntimeStage\*" -DestinationPath $RuntimeZip -CompressionLevel Optimal

# 4. Compile mindspace-app (PearMind) & mindspace-uninstaller
Write-Host "[4/9] Compiling PearMind and Uninstaller (Rust gnullvm)..."
$TargetTriple = "x86_64-pc-windows-gnullvm"
cargo build --release --target $TargetTriple -p mindspace-app -p mindspace-uninstaller
if ($LASTEXITCODE -ne 0) { throw "Rust build failed for app/uninstaller." }

$BuiltApp = Join-Path $Root "target\$TargetTriple\release\mindspace-app.exe"
$BuiltUninst = Join-Path $Root "target\$TargetTriple\release\mindspace-uninstaller.exe"

if (Test-Path $AppOutDir) { Remove-Item $AppOutDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $AppOutDir | Out-Null
$AppExe = Join-Path $AppOutDir "PearMind.exe"
$UninstExe = Join-Path $AppOutDir "Uninstall.exe"
Copy-Item $BuiltApp -Destination $AppExe -Force
Copy-Item $BuiltUninst -Destination $UninstExe -Force
Copy-Item $LoaderDll, $IcoPath -Destination $AppOutDir -Force
Copy-Item (Join-Path $Root "src\www") -Destination (Join-Path $AppOutDir "www") -Recurse -Force

# 5. Create Versioned Portable EXE, Portable ZIP, Payload ZIP, and Compile Setup EXE
Write-Host "[5/9] Creating v$Version Portable & Setup EXE packages..."
Copy-Item $AppExe -Destination $PortableExe -Force
if (Test-Path $PortableZip) { Remove-Item $PortableZip -Force }
if (Test-Path $PayloadZip) { Remove-Item $PayloadZip -Force }
Compress-Archive -Path "$AppOutDir\*" -DestinationPath $PortableZip -CompressionLevel Optimal
Copy-Item $PortableZip $PayloadZip -Force

cargo build --release --target $TargetTriple -p mindspace-installer
if ($LASTEXITCODE -ne 0) { throw "Rust build failed for installer." }
Copy-Item (Join-Path $Root "target\$TargetTriple\release\mindspace-installer.exe") -Destination $SetupExe -Force

# 6. PE Import Table & Resource Verification
Write-Host "[6/9] Inspecting PE static imports..."
$ObjDump = Join-Path $LlvmBin "llvm-objdump.exe"
if (Test-Path $ObjDump) {
    $imports = & $ObjDump -p $PortableExe | Select-String "DLL Name:"
    $imports | ForEach-Object { Write-Host "  $_" }
    $bad = $imports | Where-Object { $_ -match "WebView2Loader|libgcc|libwinpthread|libstdc" }
    if ($bad) {
        throw "Unexpected non-system DLL import in standalone EXE: $bad"
    }
}

# 7. Installed Layout + Isolated Single-EXE Self-Tests
Write-Host "[7/9] Running WebView2 end-to-end self-tests (installed & isolated single-EXE)..."
$ReportPath = Join-Path $BuildDir "selftest-report.json"
if (Test-Path $ReportPath) { Remove-Item $ReportPath -Force }
$Proc = Start-Process -FilePath $AppExe -ArgumentList @("--self-test", $ReportPath) -Wait -PassThru
if ($Proc.ExitCode -ne 0) {
    if (Test-Path $ReportPath) { Get-Content $ReportPath -Raw }
    throw "Installed layout self-test exited with code $($Proc.ExitCode)."
}
$Report = Get-Content $ReportPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $Report.passed) {
    Get-Content $ReportPath -Raw
    throw "Installed layout self-test failed assertions!"
}
Write-Host "  Installed layout self-test PASSED ($($Report.totalChecks) checks)."

$IsoDir = Join-Path $BuildDir "isolated-single-exe"
if (Test-Path $IsoDir) { Remove-Item $IsoDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $IsoDir | Out-Null
$IsoExe = Join-Path $IsoDir "PearMind-Win11-Portable-v$Version-x64.exe"
Copy-Item $PortableExe -Destination $IsoExe -Force

$RuntimeCache = Join-Path $env:LOCALAPPDATA "PearMind\Runtime\v$Version"
if (Test-Path $RuntimeCache) { Remove-Item $RuntimeCache -Recurse -Force }

$IsoReportPath = Join-Path $BuildDir "isolated-report.json"
if (Test-Path $IsoReportPath) { Remove-Item $IsoReportPath -Force }
$IsoProc = Start-Process -FilePath $IsoExe -WorkingDirectory $IsoDir -ArgumentList @("--self-test", $IsoReportPath) -Wait -PassThru
if ($IsoProc.ExitCode -ne 0) {
    if (Test-Path $IsoReportPath) { Get-Content $IsoReportPath -Raw }
    throw "Isolated single-EXE self-test failed with code $($IsoProc.ExitCode)."
}
$IsoReport = Get-Content $IsoReportPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $IsoReport.passed) {
    Get-Content $IsoReportPath -Raw
    throw "Isolated single-EXE self-test failed assertions!"
}
Write-Host "  Isolated Single-EXE self-test PASSED ($($IsoReport.totalChecks) checks)."

# 8. Verify Setup EXE resolves & creates <SelectedDir>\PearMind subfolder
Write-Host "[8/9] Verifying Setup EXE path resolution & PearMind subfolder creation..."
$r1 = (& $SetupExe --test-resolve "D:\Software" | Out-String).Trim()
$r2 = (& $SetupExe --test-resolve "D:\Software\PearMind" | Out-String).Trim()
$r3 = (& $SetupExe --test-resolve "D:\" | Out-String).Trim()
if ($r1 -ne "D:\Software\PearMind") { throw "Resolve mismatch for D:\Software: got '$r1'" }
if ($r2 -ne "D:\Software\PearMind") { throw "Resolve mismatch for D:\Software\PearMind: got '$r2'" }
if ($r3 -ne "D:\PearMind") { throw "Resolve mismatch for D:\: got '$r3'" }
Write-Host "  Path resolution checks PASSED: '$r1', '$r2', '$r3'"

$VerifyParent = Join-Path $BuildDir "verify-parent"
if (Test-Path $VerifyParent) { Remove-Item $VerifyParent -Recurse -Force }
$InstProc = Start-Process -FilePath $SetupExe -ArgumentList @("--test-extract", $VerifyParent) -Wait -PassThru
if ($InstProc.ExitCode -ne 0) {
    throw "Setup test-extract failed with code $($InstProc.ExitCode)."
}
$ExpectedSub = Join-Path $VerifyParent "PearMind"
foreach ($req in @("PearMind.exe", "Uninstall.exe", "WebView2Loader.dll", "PearMind.ico", "www\index.html")) {
    if (-not (Test-Path (Join-Path $ExpectedSub $req))) {
        throw "Missing extracted file in auto-created PearMind subfolder: $ExpectedSub\$req"
    }
}
Write-Host "  Verified subfolder creation: $ExpectedSub"

# 9. Verify Local Version Detection, Upgrade, Repair & Uninstall Maintenance Flow
Write-Host "[9/9] Verifying local version detection, Upgrade, Repair & Uninstall..."
$MaintSandbox = Join-Path $BuildDir "verify-maintenance"
if (Test-Path $MaintSandbox) { Remove-Item $MaintSandbox -Recurse -Force }
$MaintProc = Start-Process -FilePath $SetupExe -ArgumentList @("--test-maintenance", $MaintSandbox) -Wait -PassThru
if ($MaintProc.ExitCode -ne 0) {
    throw "Setup maintenance self-test failed with code $($MaintProc.ExitCode)."
}
Write-Host "  Maintenance self-test PASSED (Detect -> Upgrade -> Repair -> Uninstall)."

Write-Host ""
Write-Host "=== PearMind (梨想) v$Version BUILD & VERIFICATION SUCCEEDED ==="
Get-ChildItem $DistDir | Select-Object Name, Length, LastWriteTime
Write-Host "--- HD Icons ($HdIconDir) ---"
Get-ChildItem $HdIconDir | Select-Object Name, Length
