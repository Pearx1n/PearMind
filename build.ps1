$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$Version = (Get-Content (Join-Path $Root "VERSION") -Raw).Trim()
if (-not $Version) { throw "Missing VERSION file." }

$CargoToml = Get-Content (Join-Path $Root "Cargo.toml") -Raw
if ($CargoToml -notmatch "version\s*=\s*`"$([regex]::Escape($Version))`"") {
    throw "Cargo.toml workspace version does not match VERSION ($Version)."
}
$TauriConf = Get-Content (Join-Path $Root "src-tauri\tauri.conf.json") -Raw -Encoding UTF8 | ConvertFrom-Json
if ($TauriConf.version -ne $Version) {
    throw "src-tauri/tauri.conf.json version ($($TauriConf.version)) does not match VERSION ($Version)."
}
$ReadmeRaw = Get-Content (Join-Path $Root "README.md") -Raw -Encoding UTF8
if ($ReadmeRaw -notmatch ("Version-v" + [regex]::Escape($Version))) {
    throw "README.md version badge does not match VERSION ($Version)."
}

Write-Host "=== Building PearMind v$Version (Tauri 2.x x86_64-pc-windows-msvc) ==="

$CargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE ".cargo" }
$CargoBin = Join-Path $CargoHome "bin"
if (Test-Path $CargoBin) { $env:PATH = "$CargoBin;$env:PATH" }

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw "Rust cargo not found in PATH."
}
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    throw "Node npx not found in PATH."
}

$BuildDir = Join-Path $Root "build"
$DistDir = Join-Path $Root "dist"
$HdIconDir = Join-Path $DistDir "PearMind-Icons-HD"
$IconsDir = Join-Path $Root "src-tauri\icons"
$PortableExe = Join-Path $DistDir "PearMind-Win11-Portable-v$Version-x64.exe"
$SetupExe = Join-Path $DistDir "PearMind-Win11-Setup-v$Version-x64.exe"

New-Item -ItemType Directory -Force -Path $BuildDir, $DistDir, $IconsDir | Out-Null

# Clean previous dist files and legacy unpacked folders
Get-ChildItem $DistDir -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
foreach ($oldDir in @("MindSpace-Win11-x64", "Pearmin-Win11-x64", "PearMind-Win11-x64")) {
    $p = Join-Path $DistDir $oldDir
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}

# 1. Generate Tauri multi-platform icons, 512px in-app PNG, and HD Icon Study Pack
Write-Host "[1/6] Generating multi-platform icons and HD Icon Study Pack..."
$IcoPath = Join-Path $IconsDir "icon.ico"
$PngPath = Join-Path $Root "src\www\icon.png"
if (Test-Path $HdIconDir) { Remove-Item $HdIconDir -Recurse -Force }
cargo run --release -p icon-gen -- "$IcoPath" "$PngPath" "$HdIconDir" --tauri-icons "$IconsDir"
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
foreach ($tIcon in @("32x32.png", "128x128.png", "128x128@2x.png", "icon.png", "icon.ico", "icon.icns")) {
    $fp = Join-Path $IconsDir $tIcon
    if (-not (Test-Path $fp) -or (Get-Item $fp).Length -lt 512) {
        throw "Missing or empty Tauri icon: $fp"
    }
}

# 2. Enforce Frontend ES Modules <= 800 lines, OpenDesign CSS compliance & security hygiene gates
Write-Host "[2/6] Verifying JS <= 800 lines, OpenDesign CSS, XSS gate & bundle hygiene..."
if (-not (Test-Path (Join-Path $Root "DESIGN.md")) -or -not (Test-Path (Join-Path $Root "src\www\css\tokens.css"))) {
    throw "Missing OpenDesign specification files: DESIGN.md or src\www\css\tokens.css"
}
if (-not (Test-Path (Join-Path $Root "src\www\js\vendor\purify.min.js"))) {
    throw "Missing official DOMPurify vendor bundle: src\www\js\vendor\purify.min.js"
}
$OversizeJs = Get-ChildItem (Join-Path $Root "src\www\js\*.js") | ForEach-Object {
    $cnt = (Get-Content $_.FullName).Count
    if ($cnt -gt 800) { "$($_.Name)=$cnt" }
}
if ($OversizeJs) {
    throw "JS files exceed 800-line limit: $($OversizeJs -join ', ')"
}
$BadCss = Select-String -Path (Join-Path $Root "src\www\css\*.css") -Pattern "#2563[Ee][Bb]|rgba\(37,\s*99,\s*235|rgba\(15,\s*23,\s*42"
if ($BadCss) {
    $desc = ($BadCss | Select-Object -First 5 | ForEach-Object { "$($_.Filename):$($_.LineNumber)" }) -join ", "
    throw "OpenDesign CSS compliance failed: $desc"
}
$BadJs = Select-String -Path (Join-Path $Root "src\www\js\*.js") -Pattern "ins-section|ins-title|trustedRawHtml"
if ($BadJs) {
    $desc = ($BadJs | Select-Object -First 5 | ForEach-Object { "$($_.Filename):$($_.LineNumber)" }) -join ", "
    throw "Legacy ins-* or trustedRawHtml detected in JS: $desc"
}
$BadBench = Select-String -Path (Join-Path $Root "src\www\js\*.js") -Pattern "bench-1000|bench1000|runBench1000|perf-report"
if ($BadBench) {
    throw "Forbidden bench-1000 artifact found inside JS: $($BadBench[0].Filename):$($BadBench[0].LineNumber)"
}
if ((Test-Path (Join-Path $Root "src\www\docs")) -or (Test-Path (Join-Path $Root "src\www\其他"))) {
    throw "Forbidden docs/ or 其他/ directory found inside src\www"
}
Write-Host "  Frontend & hygiene gates PASSED."

# 3. Compile Tauri 2.x Application + NSIS Installer
Write-Host "[3/6] Compiling Tauri 2.x Windows binary & NSIS installer..."
npx --yes @tauri-apps/cli@2 build --bundles nsis
if ($LASTEXITCODE -ne 0) { throw "Tauri build failed with exit code $LASTEXITCODE." }

$BuiltExe = Join-Path $Root "target\release\PearMind.exe"
if (-not (Test-Path $BuiltExe)) {
    throw "Expected compiled Tauri binary missing: $BuiltExe"
}
$NsisDir = Join-Path $Root "target\release\bundle\nsis"
$NsisSetup = Get-ChildItem $NsisDir -Filter "*-setup.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $NsisSetup) {
    throw "Expected NSIS setup installer missing in $NsisDir"
}

Copy-Item $BuiltExe -Destination $PortableExe -Force
Copy-Item $NsisSetup.FullName -Destination $SetupExe -Force
Write-Host "  Portable EXE: $PortableExe ($((Get-Item $PortableExe).Length) bytes)"
Write-Host "  NSIS Setup  : $SetupExe ($((Get-Item $SetupExe).Length) bytes)"

# 4. Run Full Automated E2E Self-Test (70 Checks including V28-1 cold start < 1.5s & 1000-node perf)
Write-Host "[4/6] Running Tauri WebView2 E2E self-test..."
$ReportPath = Join-Path $BuildDir "selftest-report.json"
if (Test-Path $ReportPath) { Remove-Item $ReportPath -Force }
$Proc = Start-Process -FilePath $BuiltExe -ArgumentList @("--self-test", $ReportPath) -Wait -PassThru
if ($Proc.ExitCode -ne 0) {
    if (Test-Path $ReportPath) { Get-Content $ReportPath -Raw }
    throw "E2E self-test exited with code $($Proc.ExitCode)."
}
$Report = Get-Content $ReportPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $Report.passed -or [int]$Report.totalChecks -lt 70) {
    Get-Content $ReportPath -Raw
    throw "E2E self-test failed or check count < 70 (totalChecks=$($Report.totalChecks))."
}
Write-Host "  E2E self-test PASSED ($($Report.totalChecks) checks)."
if ($Report.metrics) {
    Write-Host "  Metrics: $($Report.metrics | ConvertTo-Json -Compress)"
}

# 5. Run Windows Job Object Orphan Process Termination Test
Write-Host "[5/6] Running Windows Job Object WebView2 orphan termination test..."
$HoldPath = Join-Path $BuildDir "job-hold-pids.json"
if (Test-Path $HoldPath) { Remove-Item $HoldPath -Force }
$HoldProc = Start-Process -FilePath $BuiltExe -ArgumentList @("--test-job-hold", $HoldPath) -PassThru
$WaitStart = [DateTime]::UtcNow
while (-not (Test-Path $HoldPath) -and ([DateTime]::UtcNow - $WaitStart).TotalSeconds -lt 15) {
    Start-Sleep -Milliseconds 150
}
if (-not (Test-Path $HoldPath)) {
    try { Stop-Process -Id $HoldProc.Id -Force -ErrorAction SilentlyContinue } catch {}
    throw "Job Object hold test did not write PID snapshot within 15s."
}
$HoldData = Get-Content $HoldPath -Raw -Encoding UTF8 | ConvertFrom-Json
$TrackedChildren = @($HoldData.webviewPids | ForEach-Object { [int]$_ })
if ($TrackedChildren.Count -eq 0) {
    try { Stop-Process -Id $HoldProc.Id -Force -ErrorAction SilentlyContinue } catch {}
    throw "No msedgewebview2.exe child processes observed during --test-job-hold!"
}
Stop-Process -Id $HoldProc.Id -Force
$KillSw = [System.Diagnostics.Stopwatch]::StartNew()
$Survivors = $TrackedChildren
while ($KillSw.Elapsed.TotalSeconds -lt 5.0 -and $Survivors.Count -gt 0) {
    Start-Sleep -Milliseconds 100
    $Survivors = @($TrackedChildren | Where-Object { $null -ne (Get-Process -Id $_ -ErrorAction SilentlyContinue) })
}
$KillSw.Stop()
if ($Survivors.Count -gt 0) {
    throw "Job Object orphan leak! Surviving msedgewebview2.exe PIDs: $($Survivors -join ', ')"
}
Write-Host "  Job Object orphan termination test PASSED ($($TrackedChildren.Count) child PIDs reaped in $([int]$KillSw.ElapsedMilliseconds)ms)."

# 6. Isolated Single-EXE Launch & Self-Test Verification
Write-Host "[6/6] Verifying isolated standalone single-EXE launch..."
$IsoDir = Join-Path $BuildDir "isolated-single-exe"
if (Test-Path $IsoDir) { Remove-Item $IsoDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $IsoDir | Out-Null
$IsoExe = Join-Path $IsoDir "PearMind-Win11-Portable-v$Version-x64.exe"
Copy-Item $PortableExe -Destination $IsoExe -Force

$IsoReportPath = Join-Path $BuildDir "isolated-report.json"
if (Test-Path $IsoReportPath) { Remove-Item $IsoReportPath -Force }
$IsoProc = Start-Process -FilePath $IsoExe -WorkingDirectory $IsoDir -ArgumentList @("--self-test", $IsoReportPath) -Wait -PassThru
if ($IsoProc.ExitCode -ne 0) {
    if (Test-Path $IsoReportPath) { Get-Content $IsoReportPath -Raw }
    throw "Isolated single-EXE self-test failed with code $($IsoProc.ExitCode)."
}
$IsoReport = Get-Content $IsoReportPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $IsoReport.passed -or [int]$IsoReport.totalChecks -lt 70) {
    Get-Content $IsoReportPath -Raw
    throw "Isolated single-EXE self-test failed assertions!"
}
Write-Host "  Isolated Single-EXE self-test PASSED ($($IsoReport.totalChecks) checks)."

# Generate MD5 & SHA256 verification files
$ArtifactsToHash = @($SetupExe, $PortableExe)
$Md5Lines = @("# PearMind v$Version Windows Checksums (MD5 / SHA256)")
foreach ($itemPath in $ArtifactsToHash) {
    $fn = Split-Path $itemPath -Leaf
    $sz = (Get-Item $itemPath).Length
    $md5 = (Get-FileHash $itemPath -Algorithm MD5).Hash
    $sha = (Get-FileHash $itemPath -Algorithm SHA256).Hash
    $Md5Lines += "$md5  $fn  ($sz bytes | SHA256: $sha)"
}
Set-Content -Path (Join-Path $Root "CHECKSUMS-MD5.txt") -Value $Md5Lines -Encoding UTF8
Set-Content -Path (Join-Path $DistDir "CHECKSUMS-MD5-v$Version.txt") -Value $Md5Lines -Encoding UTF8

Write-Host ""
Write-Host "=== PearMind v$Version WINDOWS TAURI BUILD & VERIFICATION SUCCEEDED ==="
Get-ChildItem $DistDir -File | Select-Object Name, Length, LastWriteTime
Get-Content (Join-Path $DistDir "CHECKSUMS-MD5-v$Version.txt")
