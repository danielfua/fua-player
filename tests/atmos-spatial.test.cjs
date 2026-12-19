// Sound X (Omniphony): opção desligada por padrão, bridge fora do
// pacote e download só com SHA-256 conferido.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const lock = JSON.parse(read('dependencies.lock.json'));
const mpv = lock.find(entry => entry.id === 'mpv');
assert.match(mpv.url, /mgth\/Omniphony\/releases\/download\/mpv-v0\.8\.0\/libmpv-omniphony/);
assert.equal(mpv.sha256, 'a35db5b3381b779f05ccc68d2b2d4767824c1f16596ee00b0385d555beb442f7');
assert.ok(!lock.some(entry => /harletty/.test(entry.url)), 'bridge não pode vir no pacote');

const atmos = read('app/fua-native/FuaAtmos.cs');
assert.match(atmos, /81f6a40fc6338c8adc3bc11436ff151396775b3f290f4847b378d9f3017d2903/);
assert.match(atmos, /harletty-bridge-v0\.10\.0-windows-x86_64\.zip/);
assert.match(atmos, /output_mode: binaural/);
for (const option of ['ad-orender-library', 'ad-orender-bridge-path', 'ad-orender-config', 'audio-channels'])
  assert.ok(atmos.includes(option), 'opção ausente: ' + option);
assert.match(atmos, /string\.Join\(";", paths\)/, 'bridge-path é lista de arquivos, não a pasta');
assert.ok(!/ad-orender-bridge-path", AtmosDir/.test(atmos), 'pasta na bridge-path quebra o orender_create');
assert.match(atmos, /void ToggleSpatialAtmos\(\)/, 'alternar ao vivo');
assert.match(atmos, /Send\("set", "ad", target \? "orender" : ""\)/, 'decoder alterna em runtime');
assert.match(atmos, /Send\("set", "audio-channels", target \? "stereo" : "auto-safe"\)/, 'canais acompanham');
assert.match(atmos, /SaveSpatialAtmos\(target\)/, 'atalho e Configurações em sincronia');
assert.match(atmos, /!AtmosBridgeInstalled\(\)/, 'sem bridge, som normal');

const native = read('app/fua-native/FuaNative.cs');
assert.ok(native.indexOf('ApplySpatialAtmos();') < native.indexOf('init(mpv)'),
  'opções Atmos antes do mpv_initialize');
assert.ok(!/audio-channels/.test(native), 'caminho normal não força canais');

for (const ui of ['app/fua-native/FuaSettings.cs', 'app/fua-native/FuaLite.cs']) {
  assert.match(read(ui), /Sound X \(experimental\)/, ui);
  assert.match(read(ui), /SoundXLogoImage\(atmosCheck\.Checked\)/, ui + ' logo troca com o checkbox');
  assert.match(read(ui), /Baixar componente Sound X/, ui);
}

const deps = read('scripts/get-dependencies.ps1');
assert.match(deps, /Filter '\*\.dll'/, 'runtime inteiro do SDK');
assert.match(deps, /orender\.dll/);
for (const build of ['scripts/build-release.ps1', 'scripts/build-lite-release.ps1'])
  assert.match(read(build), /fua-native\/runtime'\) -Filter '\*\.dll'/, build);

const shortcuts = read('app/fua-native/FuaShortcuts.cs');
assert.match(shortcuts, /"atmos-overlay","Sound X: mostrar \/ ocultar objetos",Keys\.O/, 'atalho O do overlay');
assert.match(shortcuts, /Send\("script-binding","omniphony_overlay\/toggle"\)/, 'binding do overlay');
assert.match(shortcuts, /if\(spatialAtmosActive\)Send\("script-binding"/, 'sem Atmos, só aviso');
assert.match(shortcuts, /"atmos-toggle","Ligar \/ desligar Sound X",Keys\.Shift\|Keys\.O/, 'atalho Shift+O do Sound X');
assert.match(shortcuts, /case "atmos-toggle":ToggleSpatialAtmos\(\);break;/, 'Shift+O alterna o Atmos');
assert.ok(!/new\[\]\{"osd","no"\}/.test(native), 'OSD não pode suprimir o overlay');

assert.match(atmos, /Sound X ligado/, 'aviso ao ligar');
assert.match(atmos, /Sound X desligado/, 'aviso ao desligar');
assert.match(atmos, /ShowSoundXBadge\(target, target\)/, 'logo acompanha o Shift+O');
assert.match(atmos, /"overlay-add", "64"/, 'selo sobre o vídeo');
assert.match(atmos, /RefreshSoundXBadge/, 'selo acompanha o estado');
assert.match(native, /RefreshSoundXBadge\(\);/, 'selo reposiciona no resize/tick');
const logo = read('app/fua-native/FuaSoundXLogo.cs');
assert.match(logo, /SoundXLogoOnPng/, 'logo colorida embutida');
assert.match(logo, /SoundXLogoOffPng/, 'logo branca embutida');
for (const svg of ['sound-x-branca.svg', 'sound-x-colorida.svg'])
  assert.ok(fs.existsSync(path.join(root, 'app/fua-native/sound-x', svg)), svg);
assert.match(read('app/fua-native/build.ps1'), /FuaSoundXLogo\.cs/, 'logo compila no completo');
assert.match(read('scripts/build-lite.ps1'), /FuaSoundXLogo\.cs/, 'logo compila no Lite');
for (const build of ['scripts/build-release.ps1', 'scripts/build-lite-release.ps1'])
  assert.match(read(build), /sound-x-colorida\.svg/, build + ' empacota a logo');
assert.match(read('README.md'), /Sound X \(experimental/, 'README renomeado');

console.log('PASS: Sound X opt-in, logo branca/colorida, bridge externa verificada, runtime empacotado, atalhos do overlay e do Sound X');
