const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// Arrastar o filme pro executável da raiz / Abrir com: o launcher repassa
// o arquivo (em qualquer posição) pro player em modo standalone.
const launcher = read('scripts/Launcher.cs');
assert.match(launcher, /Array\.Find\(args,a=>!a\.StartsWith\("--"\)\)/, 'launcher acha o arquivo entre os argumentos');
assert.match(launcher, /--standalone/, 'launcher abre direto, sem biblioteca');

// Player: arquivo em qualquer posição vira abertura direta, mesmo sem a
// flag --standalone (ex.: Abrir com apontando pro exe do fua-native).
const native = read('app/fua-native/FuaNative.cs');
assert.match(native, /foreach\(string a in args\)if\(!a\.StartsWith\("--"\)&&File\.Exists\(a\)\)\{directFile=Path\.GetFullPath\(a\);break;\}/, 'player acha o arquivo entre os argumentos');
assert.match(native, /standalone=LiteMode\|\|Array\.IndexOf\(args,"--standalone"\)>=0\|\|\(directFile!=null&&!bridgeMode&&Array\.IndexOf\(args,"--library"\)<0\)/, 'arquivo sem bridge/biblioteca é standalone');
assert.match(native, /else if\(directFile!=null\)Open\(directFile,0\);/, 'player abre o arquivo direto');
assert.match(native, /Abertura direta: /, 'abertura direta fica registrada no native.log');

// Caminho pelo node (atalho/associação via native-launcher): o arquivo não
// pode ser ignorado caindo na biblioteca; vai pro endpoint de abertura.
const nodeLauncher = read('app/native-launcher.cjs');
assert.match(nodeLauncher, /process\.argv\.slice\(2\)\.find\(a=>!a\.startsWith\('--'\)\)/, 'native-launcher lê o arquivo do argumento');
assert.match(nodeLauncher, /request\('api\/native\/open','POST',\{file:path\.resolve\(file\)\}\)/, 'native-launcher pede abertura direta');
const server = read('app/native-server.cjs');
assert.match(server, /u\.pathname==='\/api\/native\/open'&&req\.method==='POST'/, 'servidor tem endpoint de abertura direta');
assert.match(server, /bridge\.cjs'\)\.open\(path\.resolve\(file\),0\)/, 'endpoint abre o filme no player');

console.log('PASS: abertura direta com argumento de arquivo (launcher, player e native-launcher)');

// Associação de arquivos: sem registro no HKCU o Windows não deixa escolher
// o Fua como padrão pra .mkv. Registra ProgID + OpenWithProgids +
// Capabilities/RegisteredApplications, sem escrever UserChoice (hash).
const association = read('app/fua-native/FuaFileAssociation.cs');
assert.match(association, /Registry\.CurrentUser\.CreateSubKey\(@"Software\\Classes"\)/, 'registro por usuário, sem admin');
assert.match(association, /OpenWithProgids/, 'aparece em Abrir com');
assert.match(association, /RegisteredApplications/, 'aparece em Aplicativos padrão');
assert.match(association, /FileAssociations/, 'capabilities por extensão');
assert.match(association, /"\.mkv"/, 'mkv registrado');
assert.doesNotMatch(association.replace(/^\s*\/\/.*$/gm,''), /UserChoice/, 'não força o padrão');
assert.match(native, /FuaFileAssociation\.Register\(/, 'player registra ao abrir');
assert.match(launcher, /FuaFileAssociation\.Register\(Path\.Combine\(root,"FuaPlayer\.exe"\)/, 'launcher registra ao abrir');
assert.match(read('app/fua-native/build.ps1'), /FuaFileAssociation\.cs/, 'associação compila no completo');
console.log('PASS: associação de vídeo registrada no HKCU (ProgID, Abrir com, Aplicativos padrão)');
