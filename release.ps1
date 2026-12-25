# Packs w0rmerDock 2 for other PCs: dist\w0rmerDock2-<version>-win-x64.zip. It brings its own .NET, starts with an empty
# dock and has nothing of yours in it. Your own dock in dist\w0rmerDock2 is left alone.
#
#   .\release.ps1            make the zip
#   .\release.ps1 -Publish   and put it on the release page, with docs\release-notes.md as its text
#
# The version is the one in src\Host\W0rmerDock.csproj. Needs the same as build.ps1, and GitHub's "gh" to publish.
param([switch]$Publish)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$version = ([xml](Get-Content src\Host\W0rmerDock.csproj)).SelectSingleNode('//Version').InnerText
$work = "$PSScriptRoot\dist\release"
$folder = "$work\w0rmerDock2"
$zip = "$PSScriptRoot\dist\w0rmerDock2-$version-win-x64.zip"

function Step([string]$what, [scriptblock]$run) {
    Write-Host "> $what" -ForegroundColor Cyan
    & $run
    if ($LASTEXITCODE) { throw "$what failed." }
}

if ($Publish -and ((git status --porcelain) -or (git rev-parse HEAD) -ne (git rev-parse '@{upstream}'))) {
    throw 'What is published has to be on GitHub as well. Commit and push first.'
}

if (Test-Path $work) { Remove-Item $work -Recurse -Force }
Step 'Building the pages' { npm.cmd --prefix src/Ui run build --silent -- --logLevel warn }
Step 'Building the program, with .NET in it' {
    dotnet publish src/Host -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o $folder -v quiet --nologo
}

Write-Host '> Packing' -ForegroundColor Cyan
(Get-Content docs\read-me-first.txt) -replace '\{version\}', $version | Set-Content "$folder\READ ME FIRST.txt"

# What others have made has to come with its licence.
$packages = if ($env:NUGET_PACKAGES) { $env:NUGET_PACKAGES } else { "$HOME\.nuget\packages" }
$newest = { param($name) (Get-ChildItem "$packages\$name" -Directory | Sort-Object { [version]($_.Name -replace '-.*') } | Select-Object -Last 1).FullName }
$net = & $newest 'microsoft.netcore.app.runtime.win-x64'
$webview = & $newest 'microsoft.web.webview2'
$js = 'src\Ui\node_modules'
# Then what ends up in the built pages. Packages whose licence says the same, word for word, share one file.
$licences = [ordered]@{
    '.NET' = "$net\LICENSE.TXT"; '.NET, parts by others' = "$net\THIRD-PARTY-NOTICES.TXT"
    'WebView2' = "$webview\LICENSE.txt"; 'WebView2, parts by others' = "$webview\NOTICE.txt"
    'React' = "$js\react\LICENSE"                          # react, react-dom, scheduler
    'Motion' = "$js\motion\LICENSE.md"                     # motion, motion-dom, motion-utils
    'Motion, framer-motion' = "$js\framer-motion\LICENSE.md"
    'TipTap' = "$js\@tiptap\core\LICENSE.md"               # everything called @tiptap
    'ProseMirror' = "$js\prosemirror-model\LICENSE"        # everything called prosemirror, but for the tables
    'ProseMirror, tables' = "$js\prosemirror-tables\LICENSE"
    'orderedmap and w3c-keyname' = "$js\orderedmap\LICENSE"
    'rope-sequence' = "$js\rope-sequence\LICENSE"
    'markdown-it' = "$js\markdown-it\LICENSE"
    'linkify-it' = "$js\linkify-it\LICENSE"
    'mdurl' = "$js\mdurl\LICENSE"
    'punycode.js and uc.micro' = "$js\punycode.js\LICENSE-MIT.txt"
    'entities' = "$js\entities\LICENSE"
    'linkifyjs' = "$js\linkifyjs\LICENSE"
    'lowlight' = "$js\lowlight\license"
    'highlight.js' = "$js\highlight.js\LICENSE"
    # The tools that build the pages leave a little code of their own in them.
    'Vite' = "$js\vite\LICENSE.md"
    'Rolldown' = "$js\rolldown\LICENSE"; 'Rolldown, parts by others' = "$js\rolldown\THIRD-PARTY-LICENSE"
}
New-Item "$folder\licences" -ItemType Directory | Out-Null
foreach ($name in $licences.Keys) { Copy-Item $licences[$name] "$folder\licences\$name.txt" }

if (Test-Path "$folder\data") { throw 'There are settings in the folder that is about to be packed.' }
if (Test-Path $zip) { Remove-Item $zip }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($folder, $zip, 'Optimal', $true)
Remove-Item $work -Recurse -Force
Write-Host ('Done: {0} ({1:0} MB)' -f $zip, ((Get-Item $zip).Length / 1MB)) -ForegroundColor Green

if ($Publish) {
    Step "Publishing version $version" {
        gh release create "v$version" $zip --title "w0rmerDock $version" --notes-file docs\release-notes.md --target (git rev-parse HEAD)
    }
}
