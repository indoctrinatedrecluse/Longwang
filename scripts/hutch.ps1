$ErrorActionPreference = "Stop"

$hutchRoot = Join-Path $env:USERPROFILE ".hutch"

function Find-Hutch {
    if (-not (Test-Path $hutchRoot)) { return $null }
    return Get-ChildItem -Path $hutchRoot -Recurse -Filter "hutch.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}

$hutchExe = Find-Hutch
if (-not $hutchExe) {
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    bun x electrobun@2.0.7 --help 2>&1 | Out-Null
    $ErrorActionPreference = $prevPref
    $hutchExe = Find-Hutch
}

if (-not $hutchExe) {
    throw "hutch.exe not found under $hutchRoot."
}

$hutchDir = Split-Path -Parent $hutchExe
$env:Path = "$hutchDir;$env:Path"

& $hutchExe @args
exit $LASTEXITCODE
