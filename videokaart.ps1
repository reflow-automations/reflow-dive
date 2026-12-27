# Lets Reflow Dive hear with the large speech model on an NVIDIA video card: far fewer mistakes,
# and about three times as fast as the small model on the processor.
#   powershell -ExecutionPolicy Bypass -File videokaart.ps1          on
#   powershell -ExecutionPolicy Bypass -File videokaart.ps1 -Uit     off
# Nothing is downloaded. It uses files that are on this computer already, and only when they are
# exactly the ones below. They take no extra space: both names point at the same file.
param([switch]$Uit)
$ErrorActionPreference = 'Stop'
$user = [Environment]::GetFolderPath('UserProfile')
$programs = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs'
$base = Join-Path $user '.claude-dive'
$model = Join-Path $base 'model-gpu'
$quick = Join-Path $base 'model-turbo'
$cuda = Join-Path $base 'cuda'
if ($Uit) {
    foreach ($folder in $model, $quick, $cuda) { if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force } }
    Write-Host 'Reflow Dive luistert weer met het kleine model op de processor. Start hem opnieuw.'
    exit 0
}
# Systran/faster-whisper-large-v3 at revision edaa852ec7e145841d8ffdb056a99866b5f0a478.
$hub = Join-Path $user '.cache\huggingface\hub\models--Systran--faster-whisper-large-v3\snapshots\edaa852ec7e145841d8ffdb056a99866b5f0a478'
$ollama = Join-Path $programs 'Ollama\lib\ollama\cuda_v12'
$wanted = @(
    @($hub, $model, 'model.bin', '69f74147e3334731bc3a76048724833325d2ec74642fb52620eda87352e3d4f1'),
    @($hub, $model, 'tokenizer.json', '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca'),
    @($hub, $model, 'vocabulary.json', 'c69260f2ab26d659b7c398f9a2b2b48ed0df16c3b47d7326782fd9cba71690c1'),
    @($hub, $model, 'config.json', 'a9306624f5ec14270a014b647e5c316b6e03a662c369758d1b90697a7b0655b9'),
    @($hub, $model, 'preprocessor_config.json', '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711'),
    @($ollama, $cuda, 'cublas64_12.dll', '948B510D7F2690385AD579113CF9999A5E1F8C2F8D1EA6EE82253C56321BB533'),
    @($ollama, $cuda, 'cublasLt64_12.dll', 'DC09C51F773756087605EDB13355DF7AEEA199A611AB8DCF410F2B8E3D927F8B')
)
if (-not (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) { Write-Host 'Geen NVIDIA-videokaart gevonden. Er is niets veranderd.'; exit 1 }
$null = New-Item -ItemType Directory -Force $model, $cuda
foreach ($item in $wanted) {
    $from, $folder, $name, $hash = $item
    $to = Join-Path $folder $name
    if ((Test-Path -LiteralPath $to) -and (Get-FileHash -Algorithm SHA256 -LiteralPath $to).Hash -eq $hash) { continue }
    $source = Join-Path $from $name
    if (-not (Test-Path -LiteralPath $source)) { Write-Host "Dit bestand staat niet op je pc: $source. Reflow Dive blijft het kleine model gebruiken."; exit 1 }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $source).Hash -ne $hash) { Write-Host "Dit bestand is anders dan verwacht, dus ik gebruik het niet: $source"; exit 1 }
    if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Force }
    try { $null = New-Item -ItemType HardLink -Path $to -Target $source } catch { Copy-Item -LiteralPath $source -Destination $to }
}
Write-Host 'Reflow Dive luistert voortaan met het grote model op je videokaart. Start hem opnieuw.'

# A second, quick model. It lets Claude begin while you take a breath. The large one keeps the last
# word, so without this everything works as before, only a little later.
# faster-whisper-large-v3-turbo at revision 0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf.
$turbo = Join-Path $user '.cache\huggingface\hub\models--mobiuslabsgmbh--faster-whisper-large-v3-turbo\snapshots\0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf'
$files = @(
    @('model.bin', 'e76620f83d5f5b69efd3d87e3dc180c1bd21df9fbebacfd4335e5e1efcc018da'),
    @('tokenizer.json', '297b13372ac43916285644fb9687add3cc62ee2a1adb60da3dc25cc94c1871fd'),
    @('vocabulary.json', 'c69260f2ab26d659b7c398f9a2b2b48ed0df16c3b47d7326782fd9cba71690c1'),
    @('config.json', 'b0253ea6c0d3bea6b1e19e91a02acfd3b53f4467362efcb5a3e6b16c9b3a9b7e'),
    @('preprocessor_config.json', '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711')
)
$bad = $files | Where-Object {
    $source = Join-Path $turbo $_[0]
    -not (Test-Path -LiteralPath $source) -or (Get-FileHash -Algorithm SHA256 -LiteralPath $source).Hash -ne $_[1]
}
if ($bad) { Write-Host 'Het snelle model staat niet op je pc, of het is anders dan verwacht. Alles werkt, alleen begint Claude dan niet alvast.'; exit 0 }
$null = New-Item -ItemType Directory -Force $quick
# The model itself comes last: the program looks for that one.
foreach ($item in $files[1..4] + , $files[0]) {
    $to = Join-Path $quick $item[0]
    if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Force }
    try { $null = New-Item -ItemType HardLink -Path $to -Target (Join-Path $turbo $item[0]) } catch { Copy-Item -LiteralPath (Join-Path $turbo $item[0]) -Destination $to }
}
Write-Host 'Het snelle model doet mee: Claude begint al als je even ademhaalt.'
