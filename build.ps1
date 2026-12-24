# Builds w0rmerDock 2 into dist\w0rmerDock2. Your settings (the "data" folder in there) are never touched; a dock that
# is built for the first time starts with the ones in "settings".
# If the dock is running from there, it is closed for the update and started again.
#
#   .\build.ps1          build
#   .\build.ps1 -Test    run the tests first
#
# Needs the .NET 10 SDK and Node.js 22 or newer.
param([switch]$Test)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$dist = "$PSScriptRoot\dist\w0rmerDock2"
$fresh = "$PSScriptRoot\dist\new"
$exe = "$dist\w0rmerDock2.exe"

function Step([string]$what, [scriptblock]$run) {
    Write-Host "> $what" -ForegroundColor Cyan
    & $run
    if ($LASTEXITCODE) { throw "$what failed." }
}

foreach ($tool in 'dotnet', 'npm.cmd') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool was not found. Install the .NET 10 SDK and Node.js first." }
}

# npm notes down when it last installed; only do it again when the list of packages has changed since.
$installed = Get-Item src\Ui\node_modules\.package-lock.json -ErrorAction SilentlyContinue
if (-not $installed -or $installed.LastWriteTime -lt (Get-Item src\Ui\package-lock.json).LastWriteTime) {
    Step 'Getting the packages for the pages' { npm.cmd --prefix src/Ui ci --no-audit --no-fund }
}

Step 'Building the pages' { npm.cmd --prefix src/Ui run build --silent -- --logLevel warn }

if ($Test) {
    Step 'Testing the pages' { npm.cmd --prefix src/Ui test --silent }
    Step 'Testing the program' {
        dotnet build tests/Host.Tests -c Release -v quiet --nologo
        if (-not $LASTEXITCODE) { & tests\Host.Tests\bin\Release\net10.0-windows\Host.Tests.exe }
    }
    # Two browsers at a time: more would slow each other down until things time out.
    Step 'Testing the dock in a browser' { node --test --test-concurrency=2 "tests/Ui.E2E/*.test.mjs" }
}

if (Test-Path $fresh) { Remove-Item $fresh -Recurse -Force }
Step 'Building the program' { dotnet publish src/Host -c Release -r win-x64 --self-contained false -o $fresh -v quiet --nologo }

$running = @(Get-Process w0rmerDock2 -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })
if ($running) {
    Write-Host '> Closing the running dock' -ForegroundColor Cyan
    Start-Process $exe '--quit' -Wait
    foreach ($process in $running) {
        if (-not $process.WaitForExit(10000)) { throw 'The running dock did not close. Close it from its tray icon, then try again.' }
    }
}

# Replace the program's own files and nothing else.
New-Item $dist -ItemType Directory -Force | Out-Null
foreach ($item in Get-ChildItem $fresh) {
    $old = Join-Path $dist $item.Name
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }
    Move-Item $item.FullName $dist
}
Remove-Item $fresh -Recurse -Force
if (-not (Test-Path "$dist\data") -and (Test-Path settings)) { Copy-Item settings "$dist\data" -Recurse }

if ($running) { Start-Process $exe }
Write-Host "Done: $exe" -ForegroundColor Green
