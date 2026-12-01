param(
    [string]$Config = "Release"
)

$ErrorActionPreference = "Stop"
$vsWhere = "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe"
$vsPath = & $vsWhere -latest -property installationPath
if (-not $vsPath) {
    throw "Visual Studio installation not found"
}

$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
$cmake  = Join-Path $vsPath "Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe"
$ninja  = Join-Path $vsPath "Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe"
$ctest  = Join-Path $vsPath "Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\ctest.exe"

$nativeDir = (Resolve-Path (Join-Path $PSScriptRoot "..\native")).Path
$buildDir = Join-Path $nativeDir "build"

$line = "call `"$vcvars`" > nul && `"$cmake`" -S `"$nativeDir`" -B `"$buildDir`" -G Ninja -DCMAKE_MAKE_PROGRAM=`"$ninja`" -DCMAKE_BUILD_TYPE=$Config && `"$cmake`" --build `"$buildDir`" --config $Config && `"$ctest`" --test-dir `"$buildDir`" --output-on-failure"

cmd.exe /c $line
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
