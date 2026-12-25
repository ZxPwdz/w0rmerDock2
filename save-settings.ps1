# Keeps the settings of your dock (icons, folders, looks, hotkeys) in the project: copies them from dist\w0rmerDock2 into
# "settings", which is what a fresh clone starts with. Commit that folder afterwards.
$ErrorActionPreference = 'Stop'
$data = "$PSScriptRoot\dist\w0rmerDock2\data"
$settings = "$PSScriptRoot\settings"

if (-not (Test-Path "$data\dock.json")) { throw 'There are no settings in dist\w0rmerDock2 yet. Run build.ps1 and start the dock first.' }

if (Test-Path $settings) { Remove-Item $settings -Recurse -Force }
New-Item $settings -ItemType Directory | Out-Null
foreach ($part in 'dock.json', 'icons', 'shortcuts', 'themes') {
    if (Test-Path "$data\$part") { Copy-Item "$data\$part" $settings -Recurse }
}

# Notes are private, and so are the names of those that a panel on the desktop shows.
$config = [IO.File]::ReadAllText("$settings\dock.json")
[IO.File]::WriteAllText("$settings\dock.json", ($config -replace ',\s*"note":\s*"(?:[^"\\]|\\.)*"', ''))

Write-Host "Saved in $settings" -ForegroundColor Green
