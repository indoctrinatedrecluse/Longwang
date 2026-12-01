<#
.SYNOPSIS
    Verbose, robust local launcher for Longwang (龍王) — Code Studio & C++23 IDE.

.DESCRIPTION
    Performs full environment preflight checks, builds the C++23 native core
    (longwang_core.dll + dragon_metrics_ext.dll) via CMake/Ninja/MSVC, optionally
    runs TypeScript & Bun integration tests, builds the SolidJS/Vite frontend, and
    launches Longwang via Electrobun/Hutch.

.PARAMETER Mode
    Launch mode:
      dev        - Build native + Vite bundle + launch Electrobun in watch mode (default)
      hmr        - Launch Vite HMR dev server (:5173) alongside Electrobun
      packaged   - Build dev-win-x64 bundle and launch Longwang-dev\bin\launcher.exe directly
      build-only - Build native, frontend, and dev-win-x64 bundle without launching UI

.PARAMETER RunTests
    Run TypeScript typecheck (tsc --noEmit) and Bun integration tests (bun test) before launch.

.PARAMETER SkipNative
    Skip rebuilding C++23 DLLs if native/build/longwang_core.dll already exists.

.PARAMETER Clean
    Remove dist/ and build/ before building.

.EXAMPLE
    .\scripts\run.ps1
    .\scripts\run.ps1 -Mode hmr
    .\scripts\run.ps1 -Mode packaged -RunTests
    .\scripts\run.ps1 -Mode build-only -Clean -RunTests
#>

[CmdletBinding()]
param(
    [ValidateSet("dev", "hmr", "packaged", "build-only")]
    [string]$Mode = "dev",

    [switch]$RunTests,
    [switch]$SkipNative,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$scriptStart = Get-Date
$originalLocation = Get-Location
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Write-Banner {
    Write-Host ""
    Write-Host "==================================================================" -ForegroundColor DarkCyan
    Write-Host "  LONGWANG (龍王) — Local Test Launcher" -ForegroundColor Cyan
    Write-Host "  Mode: $Mode | Root: $repoRoot" -ForegroundColor Gray
    Write-Host "==================================================================" -ForegroundColor DarkCyan
}

function Write-Step {
    param([int]$Index, [int]$Total, [string]$Title)
    Write-Host ""
    Write-Host ("[{0}/{1}] {2}" -f $Index, $Total, $Title) -ForegroundColor Yellow
}

function Write-Info {
    param([string]$Message)
    Write-Host ("  -> {0}" -f $Message) -ForegroundColor Gray
}

function Write-Ok {
    param([string]$Message)
    Write-Host ("  [OK] {0}" -f $Message) -ForegroundColor Green
}

function Write-WarnLine {
    param([string]$Message)
    Write-Host ("  [WARN] {0}" -f $Message) -ForegroundColor DarkYellow
}

function Refresh-UserPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $combined = @($machinePath, $userPath) -join ";"
    if ($combined) {
        $env:Path = "$combined;$env:Path"
    }
}

function Find-HutchExe {
    $hutchRoot = Join-Path $env:USERPROFILE ".hutch"
    if (-not (Test-Path $hutchRoot)) {
        return $null
    }
    $found = Get-ChildItem -Path $hutchRoot -Recurse -Filter "hutch.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1 -ExpandProperty FullName
    return $found
}

function Invoke-Checked {
    param(
        [string]$Label,
        [scriptblock]$Action
    )
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    & $Action
    $code = $LASTEXITCODE
    $sw.Stop()
    if ($null -ne $code -and $code -ne 0) {
        throw "$Label failed with exit code $code after $($sw.ElapsedMilliseconds)ms."
    }
    Write-Ok "$Label completed in $([math]::Round($sw.Elapsed.TotalSeconds, 2))s"
}

try {
    Set-Location $repoRoot
    Write-Banner
    Refresh-UserPath

    $totalSteps = 5

    # ------------------------------------------------------------------
    # Step 1: Environment & Asset Preflight
    # ------------------------------------------------------------------
    Write-Step -Index 1 -Total $totalSteps -Title "Environment, Toolchain & Backdrop Preflight"

    $bunCmd = Get-Command bun -ErrorAction SilentlyContinue
    if (-not $bunCmd) {
        throw "Bun is not installed or not on PATH. Install via: winget install -e --id Oven-sh.Bun"
    }
    $bunVer = (& bun --version).Trim()
    Write-Ok "Bun $bunVer ($($bunCmd.Source))"

    $vswhere = "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path $vswhere)) {
        throw "Visual Studio Installer (vswhere.exe) not found at $vswhere"
    }
    $vsPath = (& $vswhere -latest -property installationPath).Trim()
    if (-not $vsPath -or -not (Test-Path $vsPath)) {
        throw "Visual Studio C++ installation not found."
    }
    Write-Ok "Visual Studio: $vsPath"

    $hutchExe = Find-HutchExe
    if (-not $hutchExe) {
        Write-Info "hutch.exe not found under $env:USERPROFILE\.hutch — bootstrapping via bun x electrobun..."
        & bun x electrobun@latest --help | Out-Null
        $hutchExe = Find-HutchExe
        if (-not $hutchExe) {
            throw "Failed to locate hutch.exe after Electrobun bootstrap."
        }
    }
    $hutchDir = Split-Path -Parent $hutchExe
    $env:Path = "$hutchDir;$env:Path"
    Write-Ok "Hutch CLI: $hutchExe"

    if (-not (Test-Path (Join-Path $repoRoot "node_modules"))) {
        Write-Info "node_modules missing — running 'bun install --frozen-lockfile'..."
        Invoke-Checked "bun install" { & bun install --frozen-lockfile }
    } else {
        Write-Ok "node_modules present"
    }

    $stillsDir = Join-Path $repoRoot "src\mainview\public\backdrops\stills"
    $videosDir = Join-Path $repoRoot "src\mainview\public\backdrops\videos"
    $stillCount = @(Get-ChildItem $stillsDir -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in ".png", ".webp", ".jpg" }).Count
    $videoCount = @(Get-ChildItem $videosDir -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in ".mp4", ".webm" }).Count
    Write-Ok "Backdrops discovered: $stillCount still(s), $videoCount video(s)"

    if ($Clean) {
        Write-Info "Cleaning dist/ and build/..."
        foreach ($dirName in @("dist", "build")) {
            $target = Join-Path $repoRoot $dirName
            if (Test-Path $target) {
                Remove-Item -Recurse -Force $target
                Write-Info "Removed $target"
            }
        }
    }

    # ------------------------------------------------------------------
    # Step 2: Native C++23 Build (CMake + Ninja + MSVC + CTest)
    # ------------------------------------------------------------------
    Write-Step -Index 2 -Total $totalSteps -Title "Native C++23 Core & Extension DLLs"

    $coreDll = Join-Path $repoRoot "native\build\longwang_core.dll"
    $extDll = Join-Path $repoRoot "native\build\extensions\dragon_metrics_ext.dll"

    if ($SkipNative -and (Test-Path $coreDll) -and (Test-Path $extDll)) {
        Write-WarnLine "Skipping native C++23 build (-SkipNative); existing DLLs found."
    } else {
        Invoke-Checked "C++23 native build & CTest" {
            & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "build-native.ps1")
        }
    }

    if (-not (Test-Path $coreDll)) { throw "Missing compiled DLL: $coreDll" }
    if (-not (Test-Path $extDll))  { throw "Missing compiled extension DLL: $extDll" }
    Write-Ok "Verified $coreDll"
    Write-Ok "Verified $extDll"

    # ------------------------------------------------------------------
    # Step 3: Optional TypeScript & Bun Test Suite
    # ------------------------------------------------------------------
    Write-Step -Index 3 -Total $totalSteps -Title "Verification Checks"

    if ($RunTests) {
        Invoke-Checked "TypeScript check (tsc --noEmit)" { & bun x tsc --noEmit }
        Invoke-Checked "Bun integration tests (bun test)" { & bun test }
    } else {
        Write-Info "Skipping tsc/bun test (pass -RunTests to run full pre-launch suite)."
    }

    # ------------------------------------------------------------------
    # Step 4: Electrobun Devkit & Frontend Build
    # ------------------------------------------------------------------
    Write-Step -Index 4 -Total $totalSteps -Title "Electrobun Prepare & Frontend Bundle"

    Invoke-Checked "hutch electrobun prepare" { & $hutchExe electrobun prepare }

    if ($Mode -eq "hmr") {
        $portInUse = $false
        try {
            $conn = New-Object System.Net.Sockets.TcpClient
            $async = $conn.BeginConnect("127.0.0.1", 5173, $null, $null)
            if ($async.AsyncWaitHandle.WaitOne(250, $false) -and $conn.Connected) {
                $portInUse = $true
            }
            $conn.Close()
        } catch {}

        if ($portInUse) {
            throw "Port 5173 is already in use. Stop the existing Vite server before running -Mode hmr."
        }
        Write-Ok "Port 5173 is free for Vite HMR"
    } else {
        Invoke-Checked "Vite production bundle (vite build)" { & bun x vite build }
    }

    # ------------------------------------------------------------------
    # Step 5: Launch Longwang
    # ------------------------------------------------------------------
    Write-Step -Index 5 -Total $totalSteps -Title "Launch Longwang ($Mode)"

    $elapsedTotal = [math]::Round(((Get-Date) - $scriptStart).TotalSeconds, 2)
    Write-Info "Preflight & build finished in ${elapsedTotal}s"

    switch ($Mode) {
        "build-only" {
            Invoke-Checked "hutch electrobun build --env=dev" { & $hutchExe electrobun build --env=dev }
            $launcher = Join-Path $repoRoot "build\dev-win-x64\Longwang-dev\bin\launcher.exe"
            Write-Ok "Packaged executable ready: $launcher"
        }
        "packaged" {
            Invoke-Checked "hutch electrobun build --env=dev" { & $hutchExe electrobun build --env=dev }
            $launcher = Join-Path $repoRoot "build\dev-win-x64\Longwang-dev\bin\launcher.exe"
            if (-not (Test-Path $launcher)) {
                throw "Packaged launcher not found at $launcher"
            }
            Write-Info "Starting $launcher ..."
            $proc = Start-Process -FilePath $launcher -WorkingDirectory $repoRoot -PassThru
            Write-Ok "Longwang launched (PID $($proc.Id))"
        }
        "dev" {
            Write-Info "Starting Electrobun dev watcher (Ctrl+C to stop)..."
            & $hutchExe electrobun dev --watch
            if ($LASTEXITCODE -ne 0) {
                throw "electrobun dev exited with status $LASTEXITCODE"
            }
        }
        "hmr" {
            Write-Info "Starting Vite HMR (:5173) + Electrobun main process (Ctrl+C to stop)..."
            & bun x concurrently "bun x vite --port 5173" "`"$hutchExe`" electrobun dev"
            if ($LASTEXITCODE -ne 0) {
                throw "HMR dev session exited with status $LASTEXITCODE"
            }
        }
    }
}
catch {
    Write-Host ""
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Set-Location $originalLocation
}
