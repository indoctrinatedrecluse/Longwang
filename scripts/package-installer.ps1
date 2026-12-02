param(
    [Parameter(Mandatory = $true)]
    [string]$Tag,
    [string]$OutDir = "release-assets"
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $Root

try {
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

    $SfxStub = Join-Path $Root "native\build\longwang_sfx.exe"
    $IconFile = Join-Path $Root "assets\longwang.ico"

    $TarZst = Join-Path $Root "artifacts\stable-win-x64-Longwang.tar.zst"
    if (-not (Test-Path $TarZst)) {
        $InnerCandidate = Get-ChildItem (Join-Path $Root "build\stable-win-x64\Longwang\Resources") -Filter "*.tar.zst" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($InnerCandidate) {
            $TarZst = $InnerCandidate.FullName
        }
    }

    if (-not (Test-Path $SfxStub)) {
        throw "Missing SFX wizard binary: $SfxStub (run build-native.ps1 first)"
    }
    if (-not (Test-Path $TarZst)) {
        throw "Missing Electrobun inner application archive (.tar.zst): run electrobun build --env=stable first."
    }

    $StagingRoot = Join-Path $OutDir "_staging_app"
    if (Test-Path $StagingRoot) { Remove-Item $StagingRoot -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

    $SysTar = Join-Path $env:SystemRoot "System32\tar.exe"
    $TarExe = if (Test-Path $SysTar) { $SysTar } else { "tar.exe" }

    Write-Host "[1/3] Unpacking runtime application payload from $TarZst ..." -ForegroundColor Cyan
    & $TarExe -xf $TarZst -C $StagingRoot
    if ($LASTEXITCODE -ne 0) {
        throw "tar.exe failed extracting $TarZst (exit $LASTEXITCODE)"
    }

    $AppDir = Join-Path $StagingRoot "Longwang"
    if (-not (Test-Path $AppDir)) {
        $FirstSub = Get-ChildItem $StagingRoot -Directory | Select-Object -First 1
        if (-not $FirstSub) {
            throw "Extracted archive produced no application folder."
        }
        $AppDir = $FirstSub.FullName
    }

    $RealLauncher = Join-Path $AppDir "bin\launcher.exe"
    if (-not (Test-Path $RealLauncher)) {
        throw "Missing runtime launcher inside unpacked payload: $RealLauncher"
    }
    $LauncherLen = (Get-Item $RealLauncher).Length
    if ($LauncherLen -gt 1500000) {
        throw "Invalid launcher detected ($LauncherLen bytes looks like extractor.exe stub instead of runtime launcher.exe)."
    }
    Write-Host "  [OK] Verified real runtime launcher.exe ($LauncherLen bytes)" -ForegroundColor Green

    if (Test-Path $IconFile) {
        Copy-Item -Path $IconFile -Destination (Join-Path $AppDir "longwang.ico") -Force
    }

    # 2. Build true standalone portable archive
    $OutPortableZip = Join-Path $OutDir "Longwang-$Tag-win-x64-portable.zip"
    if (Test-Path $OutPortableZip) { Remove-Item $OutPortableZip -Force }
    & $TarExe -a -cf $OutPortableZip -C $AppDir .
    if ($LASTEXITCODE -ne 0) {
        Compress-Archive -Path "$AppDir\*" -DestinationPath $OutPortableZip -Force
    }
    $zipSizeMB = [Math]::Round((Get-Item $OutPortableZip).Length / 1MB, 2)
    Write-Host "[2/3] Built portable archive: $OutPortableZip ($zipSizeMB MB)" -ForegroundColor Green

    # 3. Build self-contained themed GUI Setup.exe embedding the unpacked runtime zip + LWSFX02 trailer
    $OutSetupExe = Join-Path $OutDir "Longwang-$Tag-win-x64-Setup.exe"
    $stubBytes = [System.IO.File]::ReadAllBytes($SfxStub)
    $zipBytes = [System.IO.File]::ReadAllBytes($OutPortableZip)

    $offset = [uint64]$stubBytes.Length
    $size = [uint64]$zipBytes.Length
    $magic = [System.Text.Encoding]::ASCII.GetBytes("LWSFX02`0")

    $trailer = New-Object byte[] 24
    [System.Array]::Copy($magic, 0, $trailer, 0, 8)
    [System.Array]::Copy([System.BitConverter]::GetBytes($offset), 0, $trailer, 8, 8)
    [System.Array]::Copy([System.BitConverter]::GetBytes($size), 0, $trailer, 16, 8)

    $fs = [System.IO.File]::Create($OutSetupExe)
    try {
        $fs.Write($stubBytes, 0, $stubBytes.Length)
        $fs.Write($zipBytes, 0, $zipBytes.Length)
        $fs.Write($trailer, 0, $trailer.Length)
    } finally {
        $fs.Dispose()
    }

    if (Test-Path $StagingRoot) { Remove-Item $StagingRoot -Recurse -Force }
    $exeSizeMB = [Math]::Round((Get-Item $OutSetupExe).Length / 1MB, 2)
    Write-Host "[3/3] Built themed GUI Setup installer: $OutSetupExe ($exeSizeMB MB)" -ForegroundColor Green
} finally {
    Pop-Location
}
