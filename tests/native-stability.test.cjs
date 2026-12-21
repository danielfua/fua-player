// Estabilidade nativa: download do Sound X sem clique duplo/timeout,
// estado real quando o mpv recusa, EQ com debounce, settings atômicas,
// handler global com log e polling ocioso reduzido.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const atmos = read('app/fua-native/FuaAtmos.cs');
const native = read('app/fua-native/FuaNative.cs');
const settings = read('app/fua-native/FuaSettings.cs');
const lite = read('app/fua-native/FuaLite.cs');
const eq = read('app/fua-native/FuaEqualizer.cs');

// 1. Download: mesma tarefa para clique duplo, timeout, UI fechada no meio.
assert.match(atmos, /if \(atmosDownloadTask != null && !atmosDownloadTask\.IsCompleted\)\s*\n\s*return atmosDownloadTask;/, 'clique duplo espera o mesmo download');
assert.match(atmos, /Task\.WhenAny\(download, Task\.Delay\(120000\)\)/, 'timeout do download');
assert.match(atmos, /client\.CancelAsync\(\)/, 'timeout cancela de verdade');
assert.match(atmos, /throw new TimeoutException\(/, 'timeout vira aviso, não trava');
assert.match(atmos, /entry\.ExtractToFile\(temp, true\)/, 'extrai para temporário antes de trocar DLL');
assert.match(atmos, /File\.Replace\(extracted\[i\], target, null\)/, 'troca de DLL no fim');
for (const ui of [settings, lite]) {
  assert.match(ui, /atmosDownload\.Enabled=false/, 'botão desabilita durante o download');
  assert.match(ui, /atmosStatus\.IsDisposed/, 'fechar a janela no meio não quebra a UI');
  assert.match(ui, /atmosDownload\.IsDisposed\)atmosDownload\.Enabled=true|!atmosDownload\.IsDisposed\)atmosDownload\.Enabled=true/, 'botão reabilita ao terminar');
}

// 2. Sound X: comando síncrono, recusa restaura estado real e avisa.
assert.match(native, /Fn<SyncCommand>\("mpv_command"\)/, 'mpv_command síncrono carregado');
assert.match(atmos, /bool TrySpatialAtmos\(bool target, out string error\)/, 'troca centralizada');
assert.match(atmos, /if \(adCode < 0 \|\| channelCode < 0\)/, 'recusa detectada');
assert.match(atmos, /SendSync\("set", "ad", previous \? "orender" : ""\)/, 'restaura o decoder anterior');
assert.match(atmos, /SaveSpatialAtmos\(spatialAtmosActive\);/, 'setting grava o estado real');
assert.match(atmos, /O mpv recusou a troca do Sound X/, 'aviso da recusa');
assert.match(atmos, /spatialAtmosActive = false;/, 'recusa na abertura não mostra SX ligado');
for (const ui of [settings, lite]) {
  assert.match(ui, /ApplySpatialAtmosSetting\(atmosCheck\.Checked,out atmosError\)/, 'configurações aplicam de verdade');
  assert.match(ui, /atmosCheck\.Checked=spatialAtmosActive/, 'checkbox volta ao estado real');
}

// 3. Equalizador: som ao vivo, gravação com debounce; settings atômicas.
assert.match(eq, /ApplyEqualizer\(gains\);\s*\n\s*scheduleSave\(\);/, 'slider aplica ao vivo e agenda a gravação');
assert.doesNotMatch(eq, /ApplyEqualizer\(gains\);\s*\n\s*SaveEqualizerGains\(gains\);/, 'slider não grava a cada tick');
assert.match(eq, /new System\.Windows\.Forms\.Timer \{ Interval = 400 \}/, 'debounce de 400 ms');
assert.match(eq, /panel\.Disposed \+= \(s, e\) => \{ flushSave\(\);/, 'fechar a janela grava o pendente');
assert.match(settings, /static void WriteTextAtomic\(string path,string contents\)/, 'helper atômico');
assert.match(settings, /File\.Replace\(temp,path,null\)/, 'temp + replace');
for (const [name, source] of [
  ['audio-settings', eq],
  ['player-settings', settings],
  ['settings.json', settings],
  ['subtitle-settings', settings],
  ['subtitle-settings lite', lite],
  ['preview-settings lite', lite],
  ['video-engine lite', lite],
  ['hdr-output', read('app/fua-native/FuaDisplayColor.cs')],
  ['hdr-xp-peaks', read('app/fua-native/FuaDisplayColor.cs')],
  ['atalhos', read('app/fua-native/FuaShortcuts.cs')],
  ['histórico externo', read('app/fua-native/FuaHistory.cs')],
  ['config do Sound X', atmos],
]) assert.match(source, /WriteTextAtomic\(/, name + ' grava atômico');
assert.doesNotMatch(settings + lite + eq, /File\.WriteAllText\(DataFile\("(settings|subtitle-settings|preview-settings|player-settings|audio-settings|video-engine)/, 'sem gravação direta de settings');

// 4. Handler global com log, sem mascarar erro fatal.
assert.match(native, /Application\.ThreadException\+=/, 'handler da thread da UI');
assert.match(native, /AppDomain\.CurrentDomain\.UnhandledException\+=/, 'handler do AppDomain');
assert.match(native, /LogUnhandled\("ThreadException",e\.Exception\)/, 'erro da UI vai para o log');
assert.match(native, /IsTerminating\?" \(fatal\)"/, 'erro fatal registrado como fatal');
assert.match(native, /Application\.Exit\(\);/, 'erro da UI avisa e fecha, não mascara');

// 5. Thumbfast único por instância e polling ocioso reduzido.
const thumb = read('app/fua-native/thumbfast.lua');
assert.match(thumb, /local unique = mp\.utils\.getpid\(\)/, 'sufixo por PID');
assert.match(thumb, /options\.socket = options\.socket \.\. unique/, 'pipe único por instância');
assert.match(thumb, /options\.thumbnail = options\.thumbnail \.\. unique/, 'quadro temporário único');
assert.match(native, /if\(!bridgeMode\)return;Console\.WriteLine/, 'Emit só no modo bridge');
assert.match(native, /ready&&bottom\.Visible/, 'barra legada oculta não lê propriedades');
assert.match(native, /ticks%25==0\)\)RefreshDisplayColor/, 'display ocioso a cada 5 s');
const volume = read('app/fua-native/FuaSystemVolume.cs');
assert.match(volume, /TotalMilliseconds<900/, 'volume do sistema no máximo 1x\/s');
assert.match(volume, /Math\.Abs\(systemVolume-sentVolume\)>0\.01/, 'UI só avisada quando o volume muda');
const ui = read('app/fua-native/fua-ui.lua');
assert.match(ui, /idleTicks>=11/, 'UI pausada e parada redesenha a ~4 fps');
assert.match(ui, /not mp\.get_property_bool\('pause'\)/, 'tocando continua a 45 fps');

console.log('PASS: download travado com timeout, Sound X reflete o estado real, EQ com debounce, settings atômicas, handler global com log, thumbfast por instância e polling ocioso reduzido');
