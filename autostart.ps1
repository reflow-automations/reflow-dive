# Starts Reflow Dive with the phone on, each time you sign in to Windows.
#   powershell -ExecutionPolicy Bypass -File autostart.ps1          on
#   powershell -ExecutionPolicy Bypass -File autostart.ps1 -Uit     off
# It only makes or removes one shortcut in your own Startup folder. Task Manager shows it
# under "Startup apps", where you can switch it off as well.
param([switch]$Uit)
$ErrorActionPreference = 'Stop'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Reflow Dive.lnk'
# Its name before 2026-12-27. Two of them would start it twice.
$old = Join-Path ([Environment]::GetFolderPath('Startup')) 'Reflow Dive.lnk'
if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old }
if ($Uit) {
    if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link }
    Write-Host 'Reflow Dive start niet meer vanzelf.'
    exit 0
}
$command = Join-Path $env:USERPROFILE '.local\bin\claude-dive.cmd'
if (-not (Test-Path -LiteralPath $command)) { Write-Host 'Reflow Dive is nog niet geinstalleerd. Draai eerst install.ps1.'; exit 1 }
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = $command
$shortcut.Arguments = '--telefoon --opstart'
$shortcut.WorkingDirectory = $env:USERPROFILE
$shortcut.WindowStyle = 7
$shortcut.Description = 'Reflow Dive met de telefoon aan, een minuut na het inloggen'
$shortcut.Save()
Write-Host "Reflow Dive start voortaan vanzelf, een minuut nadat je inlogt: $link"
