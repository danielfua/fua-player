param([string]$Version='')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
if(!$Version){$Version=(Get-Content -Raw (Join-Path $root 'VERSION')).Trim()}
if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Versão inválida'}
$app=Join-Path $root 'app'
$dist=Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
& (Join-Path $app 'fua-native/build.ps1')
$compiler='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$probeSource=Join-Path $app 'fua-native/MediaProbe.cs'
$probeOutput=Join-Path $app 'fua-native/MediaProbe.exe'
& $compiler /nologo /target:exe /platform:x64 "/out:$probeOutput" $probeSource
if($LASTEXITCODE -ne 0){throw 'Falha ao compilar o leitor de metadados'}
$launcherSource=Join-Path $PSScriptRoot 'Launcher.cs'
$launcherOutput=Join-Path $app 'FuaPlayer.exe'
$icon=Join-Path $app 'fua-player-v2.ico'
& $compiler /nologo /target:winexe /platform:x64 /reference:System.Windows.Forms.dll "/win32icon:$icon" "/out:$launcherOutput" $launcherSource
if($LASTEXITCODE -ne 0){throw 'Falha ao compilar o inicializador'}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$payload=Join-Path $dist 'fua-payload.zip'
if(Test-Path -LiteralPath $payload){Remove-Item -LiteralPath $payload}
$files=@('fua-native/thumbnail-runtime-source.json','fua-native/thumbfast.lua','fua-native/shaders/Anime4K_ModeA.glsl','fua-native/shaders/Anime4K_ModeA_A.glsl','fua-native/shaders/Anime4K_ModeB.glsl','fua-native/shaders/Anime4K_ModeB_B.glsl','fua-native/shaders/Anime4K_ModeC.glsl','fua-native/shaders/Anime4K_ModeC_A.glsl','fua-native/runtime/mpv.exe','fua-native/FuaHistory.cs','fua-native/FuaDisplayColor.cs','thumbnails.cjs','fua-native/FuaThumbnail.cs','fua-native/FuaThumbnail.exe','FuaPlayer.exe','node.exe','library.html','library.css','library.js','library-meta.cjs','library-enrich.cjs','app-config.cjs','media.cjs','native-server.cjs','native-launcher.cjs','fua-player-v2.ico','fua-native/FuaPlayer.exe','fua-native/FuaNative.cs','fua-native/FuaShortcuts.cs','fua-native/FuaSettings.cs','fua-native/FuaAtmos.cs','fua-native/FuaSoundXLogo.cs','fua-native/FuaEqualizer.cs','fua-native/sound-x/sound-x-branca.svg','fua-native/sound-x/sound-x-colorida.svg','fua-native/sound-x/sx-branca.svg','fua-native/sound-x/sx-colorida.svg','fua-native/sound-x/sx-branca.png','fua-native/sound-x/sx-colorida.png','fua-native/sound-x/sx-on.bgra','fua-native/sound-x/sx-on.json','fua-native/sound-x/sx-off.bgra','fua-native/sound-x/sx-off.json','fua-native/MediaProbe.cs','fua-native/MediaProbe.exe','fua-native/bridge.cjs','fua-native/runtime-source.json','fua-native/fua-ui.lua','fua-native/player-navigation.lua','fua-native/track-flags.lua','episode-list.cjs','fua-native/episode-panel.lua','fua-native/EpisodeArtwork.cs','fua-native/EpisodeArtwork.exe','fua-native/FuaEpisodes.cs','fua-native/track-policy.lua','fua-native/fua-logo.bgra','fua-native/Microsoft.Web.WebView2.Core.dll','fua-native/Microsoft.Web.WebView2.WinForms.dll','fua-native/WebView2Loader.dll','fua-native/runtime/libmpv-2.dll','fua-native/runtime/MediaInfo.dll','licenses/THIRD-PARTY.md','licenses/Thumbfast-MPL-2.0.txt','licenses/mpv-Copyright.txt','licenses/mpv-GPL.txt','licenses/MediaInfo.html','licenses/WebView2.txt','licenses/Node.txt','licenses/GPL-3.0.txt','licenses/FreeMyTV-MIT.txt')
$files+=@('fua-native/WindowsThumbnail.exe','fua-native/WindowsThumbnail.cs','cast-photo-cache.cjs','cast-credits.cjs','title-artwork.cjs','playback-title.cjs','fua-native/TitleArtwork.cs','fua-native/TitleArtwork.exe','fua-native/CastArtwork.cs','fua-native/CastArtwork.exe','fua-native/FuaCast.cs','fua-native/FuaEpisodes.cs','fua-native/FuaSystemVolume.cs','fua-native/NAudio.dll','fua-native/title-artwork.lua','fua-native/hdr-badge.lua')
Get-ChildItem -LiteralPath (Join-Path $app 'fua-native/runtime') -Filter '*.dll' -File | ForEach-Object { $files+='fua-native/runtime/'+$_.Name }
foreach($directory in @('images/flags','fua-native/hdr-badges','fua-native/hdr-xp','fua-native/rtx-logos','fua-native/track-flags','licenses')){
 Get-ChildItem -LiteralPath (Join-Path $app $directory) -File -Recurse | ForEach-Object { $files+=$_.FullName.Substring($app.Length+1).Replace('\','/') }
}
$files=@($files|Sort-Object -Unique)
$zip=[IO.Compression.ZipFile]::Open($payload,[IO.Compression.ZipArchiveMode]::Create)
try{foreach($name in $files){$source=Join-Path $app $name;if(!(Test-Path -LiteralPath $source)){throw "Dependência ausente: $name"};[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$source,$name,[IO.Compression.CompressionLevel]::Optimal)|Out-Null}}finally{$zip.Dispose()}
$portable=Join-Path $dist "FuaPlayer-Portable-$Version-Windows-x64.zip"
Move-Item -LiteralPath $payload -Destination $portable -Force
$hash=Get-FileHash -Algorithm SHA256 -LiteralPath $portable
($hash.Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($portable)) | Set-Content -Encoding ascii ($portable+'.sha256')
$hash | Format-List