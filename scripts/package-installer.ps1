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
    $PortableDir = Join-Path $Root "build\stable-win-x64\Longwang"
    $IconFile = Join-Path $Root "assets\longwang.ico"

    if (-not (Test-Path $SfxStub)) {
        throw "Missing SFX wizard binary: $SfxStub (run build-native.ps1 first)"
    }
    if (-not (Test-Path $PortableDir)) {
        throw "Missing stable portable directory: $PortableDir"
    }

    if (Test-Path $IconFile) {
        Copy-Item -Path $IconFile -Destination (Join-Path $PortableDir "longwang.ico") -Force
    }

    # 1. Build portable zip archive
    $OutPortableZip = Join-Path $OutDir "Longwang-$Tag-win-x64-portable.zip"
    if (Test-Path $OutPortableZip) { Remove-Item $OutPortableZip -Force }
    tar.exe -a -cf $OutPortableZip -C $PortableDir .
    if ($LASTEXITCODE -ne 0) {
        Compress-Archive -Path "$PortableDir\*" -DestinationPath $OutPortableZip -Force
    }
    $zipSizeMB = [Math]::Round((Get-Item $OutPortableZip).Length / 1MB, 2)
    Write-Host "[OK] Built portable archive: $OutPortableZip ($zipSizeMB MB)" -ForegroundColor Green

    # 2. Build self-contained themed GUI Setup.exe embedding the payload zip + LWSFX02 trailer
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

    $exeSizeMB = [Math]::Round((Get-Item $OutSetupExe).Length / 1MB, 2)
    Write-Host "[OK] Built themed GUI Setup installer: $OutSetupExe ($exeSizeMB MB)" -ForegroundColor Green
} finally {
    Pop-Location
}
