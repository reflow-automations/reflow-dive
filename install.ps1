# Installs Reflow Dive on Windows. It lists what it will add and asks first.
#   powershell -ExecutionPolicy Bypass -File install.ps1          ask first
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Yes     do not ask
# Everything goes in ~\.claude-dive, apart from the `dive` and `claude-dive` commands in
# ~\.local\bin and the general tools listed below. No administrator rights are needed.
# Run it again to update.
param([switch]$Yes)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# Nothing here follows a "latest" version. Our own code and DeskDive (in motor\) come from
# this folder. What this script downloads itself has a fixed version and a hash, and a file that
# differs from its hash is refused. Not so for Node.js and ffmpeg, which come from winget, and
# Claude Code, which comes from the installer of Anthropic. Those are only installed when missing.
$RustVersion = '1.101.0'
$RustupUrl = 'https://static.rust-lang.org/rustup/archive/1.29.4/x86_64-pc-windows-gnu/rustup-init.exe'
$RustupHash = '3363f8d4543cb7fc4fccd01acfd3cab48d17d6c2243e4fd8e8cc82db71ad5def'
$GccUrl = 'https://github.com/brechtsanders/winlibs_mingw/releases/download/16.2.0posix-23.1.3-14.0.0-ucrt-r3/winlibs-x86_64-posix-seh-gcc-16.2.0-mingw-w64ucrt-14.0.0-r3.zip'
$GccHash = '3c69305081e4a647144339a936244fcf7d3d9e558319e1ad7be2cd2886d4b6a1'
$UvUrl = 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-pc-windows-msvc.zip'
$UvHash = '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'

$DutchUrl = 'https://huggingface.co/Systran/faster-whisper-small/resolve/536b0662742c02347bc0e980a01041f333bce120'
$DutchFiles = [ordered]@{
    'config.json' = 'b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828'
    'tokenizer.json' = 'fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab'
    'vocabulary.txt' = '34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913'
    'model.bin' = '3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671'
}
$ModelUrl = 'https://huggingface.co/Systran/faster-whisper-base.en/resolve/3d3d5dee26484f91867d81cb899cfcf72b96be6c'
$ModelFiles = [ordered]@{
    'config.json' = 'f3bc3821e9fc76a27bae538e11ae5b677dcdd352b4600429ce7951d398569aeb'
    'tokenizer.json' = '929c5252409436dce1b38a75d1abbcb5e132d170d8e324e4e04ed915fa2d22df'
    'vocabulary.txt' = 'ff77588746d3a2595d32ab5b69ffd7b95ce2441ac57533cb66fc3eb575a115cf'
    'model.bin' = '2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef'
}

$Source = $PSScriptRoot
$Motor = Join-Path $Source 'motor'
$HomeDir = Join-Path $env:USERPROFILE '.claude-dive'
$Model = Join-Path $HomeDir 'model'
$Bin = Join-Path $HomeDir 'bin'
$App = Join-Path $HomeDir 'app'
$Build = Join-Path $HomeDir 'build'
$Commands = Join-Path $env:USERPROFILE '.local\bin'
$Python = Join-Path $HomeDir 'venv\Scripts\python.exe'
$DeskDive = Join-Path $Bin 'deskdive.exe'
$Stamp = Join-Path $Bin 'deskdive.version'
$Utf8 = New-Object Text.UTF8Encoding $false

function Test-Tool($name) { [bool](Get-Command $name -CommandType Application -ErrorAction SilentlyContinue) }
function Stop-Install($text) { Write-Host "`n$text" -ForegroundColor Red; exit 1 }
function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Invoke-Tool($what, [scriptblock]$run) {
    & $run
    if ($LASTEXITCODE -ne 0) { Stop-Install "$what did not work (exit code $LASTEXITCODE)." }
}
function Get-Checked($url, $file, $hash) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $file
    $found = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
    if ($found -ne $hash) { Remove-Item -LiteralPath $file; Stop-Install "The download of $url is not the expected file. Nothing was started from it." }
}
function Update-Path {
    $env:Path = (@($Commands, $env:Path, [Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User')) | Where-Object { $_ }) -join ';'
}
function Test-Node { (Test-Tool node) -and [int](node -p 'process.versions.node.split(String.fromCharCode(46))[0]') -ge 22 }

if ([Environment]::OSVersion.Version.Build -lt 19041 -or -not [Environment]::Is64BitOperatingSystem) { Stop-Install 'Reflow Dive needs 64-bit Windows 10 (version 2004) or newer.' }
if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { Stop-Install 'Windows on ARM is not supported.' }
Update-Path

$packages = @()
if (-not (Test-Node)) { $packages += 'OpenJS.NodeJS.LTS' }
if (-not (Test-Tool ffmpeg)) { $packages += 'Gyan.FFmpeg' }
if ($packages -and -not (Test-Tool winget)) { Stop-Install "These are missing: $($packages -join ', '). Install 'App Installer' from the Microsoft Store, then run this again." }

# One hash over all code of DeskDive, so it is built again only when that code changes.
$parts = Get-ChildItem -LiteralPath $Motor -Recurse -File | Where-Object { $_.FullName -match '\\(src\\.*|Cargo\.(toml|lock)|build\.rs)$' } | Sort-Object FullName |
    ForEach-Object { $_.FullName.Substring($Motor.Length) + (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash }
$sha = [Security.Cryptography.SHA256]::Create()
$wanted = [BitConverter]::ToString($sha.ComputeHash($Utf8.GetBytes("$RustVersion`n$($parts -join "`n")"))) -replace '-', ''
$rebuild = -not (Test-Path -LiteralPath $DeskDive) -or -not (Test-Path -LiteralPath $Stamp) -or ([IO.File]::ReadAllText($Stamp).Trim() -ne $wanted)

Write-Host 'Reflow Dive will set up:'
foreach ($package in $packages) { Write-Host "  - $package, with winget" }
if (-not (Test-Tool claude)) { Write-Host '  - Claude Code, with the official installer from claude.ai' }
if ($rebuild) {
    Write-Host '  - DeskDive, built from the code in this folder'
    Write-Host '  - Rust and GCC to build it: about 500 MB to download, removed again afterwards'
}
Write-Host '  - uv, Python 3.12 and faster-whisper for local speech-to-text, plus speech models for Dutch (480 MB) and English (140 MB)'
Write-Host '  - the Claude Agent SDK and zod, from npm'
Write-Host "All of Reflow Dive's own files go in $HomeDir."
if (-not $Yes) {
    $answer = Read-Host 'Continue? [y/N]'
    if ($answer -notmatch '^[Yy]') { Stop-Install 'Nothing was installed.' }
}

foreach ($package in $packages) {
    Write-Step "Installing $package"
    Invoke-Tool $package { winget install --id $package --exact --source winget --accept-package-agreements --accept-source-agreements }
}
Update-Path
if (-not (Test-Node)) { Stop-Install 'Node.js 22 or newer is still not the one in use. Open a new window and check: node --version' }
if (-not (Test-Tool claude)) {
    Write-Step 'Installing Claude Code'
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
    Update-Path
}

# A running copy keeps its own files locked.
# First the one that starts Reflow Dive again by itself, then Reflow Dive, then its helpers.
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match '\\\.claude-dive\\app\\src\\listen\.mjs' } |
    Sort-Object { $_.CommandLine -notlike '*--opstart*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process deskdive, names, hands -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Bin, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
$null = New-Item -ItemType Directory -Force $Bin, $Commands

Write-Step 'Copying Reflow Dive'
if (Test-Path -LiteralPath $App) { Remove-Item -LiteralPath $App -Recurse -Force }
$null = New-Item -ItemType Directory $App
foreach ($item in 'src', 'package.json', 'package-lock.json', 'LICENSE-APACHE', 'LICENSE-MIT', 'NOTICE', 'THIRD_PARTY_LICENSES') {
    Copy-Item -LiteralPath (Join-Path $Source $item) -Destination $App -Recurse
}
Push-Location $App
try { Invoke-Tool 'npm' { npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund } } finally { Pop-Location }

Write-Step 'Setting up local speech-to-text'
$uv = Join-Path $Bin 'uv.exe'
if (-not (Test-Path -LiteralPath $uv)) {
    $zip = Join-Path $HomeDir 'uv.zip'
    Get-Checked $UvUrl $zip $UvHash
    $out = Join-Path $HomeDir 'uv-unpacked'
    Expand-Archive -LiteralPath $zip -DestinationPath $out -Force
    Copy-Item -LiteralPath (Get-ChildItem -LiteralPath $out -Recurse -Filter uv.exe | Select-Object -First 1).FullName -Destination $uv
    Remove-Item -LiteralPath $zip, $out -Recurse -Force
}
# A Python of its own: the newest one often has no build of what faster-whisper needs.
$env:UV_PYTHON_INSTALL_DIR = Join-Path $HomeDir 'python'
if (-not (Test-Path -LiteralPath $Python)) { Invoke-Tool 'Python' { & $uv venv --quiet --python 3.12 --managed-python (Join-Path $HomeDir 'venv') } }
Invoke-Tool 'faster-whisper' { & $uv pip sync --quiet --python $Python --require-hashes --only-binary :all: (Join-Path $Source 'requirements-windows.txt') }
foreach ($set in @{ Folder = $Model; Url = $ModelUrl; Files = $ModelFiles }, @{ Folder = "$Model-nl"; Url = $DutchUrl; Files = $DutchFiles }) {
    $null = New-Item -ItemType Directory -Force $set.Folder
    foreach ($file in $set.Files.Keys) {
        $path = Join-Path $set.Folder $file
        if ((Test-Path -LiteralPath $path) -and (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash -eq $set.Files[$file]) { continue }
        Get-Checked "$($set.Url)/$file" $path $set.Files[$file]
    }
}

if ($rebuild) {
    Write-Step 'Fetching Rust and GCC, only for this build'
    if (Test-Path -LiteralPath $Build) { Remove-Item -LiteralPath $Build -Recurse -Force }
    $null = New-Item -ItemType Directory $Build
    $env:RUSTUP_HOME = Join-Path $Build 'rustup'
    $env:CARGO_HOME = Join-Path $Build 'cargo'
    $path = $env:Path
    try {
        $rustup = Join-Path $Build 'rustup-init.exe'
        Get-Checked $RustupUrl $rustup $RustupHash
        Invoke-Tool 'Rust' { & $rustup -y -q --profile minimal --no-modify-path --default-host x86_64-pc-windows-gnu --default-toolchain $RustVersion }
        $zip = Join-Path $Build 'gcc.zip'
        Get-Checked $GccUrl $zip $GccHash
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $Build 'gcc'))
        $env:Path = "$(Join-Path $Build 'gcc\mingw64\bin');$(Join-Path $env:CARGO_HOME 'bin');$path"

        Write-Step 'Building DeskDive (a few minutes)'
        $code = Join-Path $Build 'src'
        Copy-Item -LiteralPath $Motor -Destination $code -Recurse
        Push-Location $code
        try { Invoke-Tool 'Building DeskDive' { cargo build --release --locked } } finally { Pop-Location }
        Copy-Item -LiteralPath (Join-Path $code 'target\release\deskdive.exe') -Destination $DeskDive -Force
        [IO.File]::WriteAllText($Stamp, $wanted, $Utf8)
    } finally {
        $env:Path = $path
        if (Test-Path -LiteralPath $Build) { $env:DIVE_BUILD = $Build; cmd /c 'rmdir /s /q "%DIVE_BUILD%"' }
    }
}

Write-Step 'Building the accessibility reader and the extra hand'
$names = Join-Path $Bin 'names.exe'
$hands = Join-Path $Bin 'hands.exe'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
Invoke-Tool 'The accessibility reader' {
    & (Join-Path $framework 'csc.exe') /nologo /optimize+ /platform:x64 "/lib:$framework\WPF" /r:UIAutomationClient.dll /r:UIAutomationTypes.dll /r:WindowsBase.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll /r:System.Core.dll "/out:$names" (Join-Path $App 'src\names.cs')
}
Invoke-Tool 'The extra hand' {
    & (Join-Path $framework 'csc.exe') /nologo /optimize+ /platform:x64 /r:System.Web.Extensions.dll /r:System.Core.dll "/out:$hands" (Join-Path $App 'src\hands.cs')
}

Write-Step 'Checking that it can hear'
$said = Join-Path $HomeDir 'said.wav'
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$english = $voice.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
if ($english) { $voice.SelectVoice($english.VoiceInfo.Name) }
$voice.SetOutputToWaveFile($said)
$voice.Speak('open the front window')
$voice.Dispose()
# Notes from the speech worker are written as errors.
$ErrorActionPreference = 'Continue'
$heard = $said | & $Python -u (Join-Path $App 'src\speech.py') 2>$null | Select-Object -Last 1
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $said) { Remove-Item -LiteralPath $said }
if ($heard -match 'window' -or (-not $english -and $heard -match '"text"')) { Write-Host 'Speech-to-text works.' } else { Stop-Install "Speech-to-text is not working: $heard" }

$run = "@echo off`r`nnode `"%USERPROFILE%\.claude-dive\app\src\listen.mjs`" %*`r`n"
[IO.File]::WriteAllText((Join-Path $Commands 'claude-dive.cmd'), $run, $Utf8)
# `dive` is the short name. Other tools use it too, so one that is not ours is left alone.
$start = 'dive'
$taken = Get-Command dive -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($taken -and -not (Select-String -LiteralPath $taken.Source -SimpleMatch '.claude-dive' -Quiet)) {
    $start = 'claude-dive'
    Write-Host "Another tool here is already called dive ($($taken.Source)), so start this one with claude-dive."
} else {
    [IO.File]::WriteAllText((Join-Path $Commands 'dive.cmd'), $run, $Utf8)
}
$onPath = ([Environment]::GetEnvironmentVariable('Path', 'User') -split ';') + ([Environment]::GetEnvironmentVariable('Path', 'Machine') -split ';')
$full = if ($onPath -contains $Commands) { $start } else { "& `"$Commands\$start.cmd`"" }

Write-Host @"

Reflow Dive is installed. Three things only you can do:

  1. Sign in to Claude Code, if you have not: run ``claude`` once.
  2. Run: $full
  3. If it hears nothing: Settings > Privacy & security > Microphone, and allow desktop apps.
"@
