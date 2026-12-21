using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Sound X (experimental): som espacial com altura para fone, via
// libmpv-omniphony + orender. Não é Dolby Atmos oficial/certificado.
// A bridge Dolby (harletty) não vem no pacote por licenciamento: é baixada
// separadamente, com verificação SHA-256, para a pasta de dados do app.
// Sem bridge, nada muda: o mpv decodifica a faixa do jeito normal.
partial class FuaNative {
 const string AtmosBridgeUrl =
  "https://github.com/harletty/harletty-bridge/releases/download/v0.10.0/harletty-bridge-v0.10.0-windows-x86_64.zip";
 const string AtmosBridgeSha256 =
  "81f6a40fc6338c8adc3bc11436ff151396775b3f290f4847b378d9f3017d2903";
 static readonly string[] AtmosBridgeFiles = {
  "harletty_dolby_bridge.dll", "harletty_dts_bridge.dll", "harletty_iamf_bridge.dll"
 };

 string AtmosDir {
  get {
   string dir = Path.Combine(DataRoot, "omniphony");
   Directory.CreateDirectory(dir);
   return dir;
  }
 }
 bool SpatialAtmosEnabled() {
  try {
   var values = AudioSettings();
   return values.ContainsKey("spatialAtmos") && Convert.ToBoolean(values["spatialAtmos"]);
  } catch { return false; }
 }
 void SaveSpatialAtmos(bool enabled) {
  var values = AudioSettings();
  values["spatialAtmos"] = enabled;
  SaveAudioSettings(values);
 }
 bool spatialAtmosActive;
 void PublishSoundXState(){if(mpv!=IntPtr.Zero)Send("set","user-data/fua-sound-x",spatialAtmosActive?"true":"false");}
 string AtmosBridgePath() {
  // ad-orender-bridge-path é lista de ARQUIVOS separados por ';' no
  // Windows; passar a pasta faz o orender_create falhar e o mpv decodifica
  // nativamente, sem objetos e sem overlay (visto no native.log).
  var paths = new List<string>();
  foreach (string name in AtmosBridgeFiles)
   paths.Add(Path.Combine(AtmosDir, name));
  return string.Join(";", paths);
 }
 bool AtmosBridgeInstalled() {
  foreach (string name in AtmosBridgeFiles)
   if (!File.Exists(Path.Combine(AtmosDir, name))) return false;
  return true;
 }
 string AtmosStatusText() {
  if (AtmosBridgeInstalled())
   return "Componente Sound X instalado. O alterna durante o filme.";
  return "Falta o componente Sound X (bridge Dolby). Sem ele, o som fica como hoje.";
 }
 // Chamado antes do mpv_initialize. Só liga o caminho espacial quando a
 // opção está ativa E a bridge existe; caso contrário não toca em nada,
 // para não forçar estéreo numa faixa 5.1/7.1 sem o efeito.
 void ApplySpatialAtmos() {
  string runtime = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime");
  string orender = Path.Combine(runtime, "orender.dll");
  if (!File.Exists(orender)) {
   if (SpatialAtmosEnabled())
    File.AppendAllText(DataFile("native.log"),
     "Sound X ligado, mas sem orender.dll; som normal." + Environment.NewLine);
   return;
  }
  string config = Path.Combine(AtmosDir, "config.yaml");
  WriteTextAtomic(config,
   "render:\r\n  binaural:\r\n    output_mode: binaural\r\n");
  // Biblioteca/bridge/config sempre apontados, mesmo com o Atmos desligado:
  // o cliente do overlay só nasce no mpv_initialize se o liborender carregar,
  // e o atalho de comparação precisa ligar o decoder sem reabrir o Player.
  var options = new List<string[]> {
   new[] { "ad-orender-library", orender },
   new[] { "ad-orender-bridge-path", AtmosBridgePath() },
   new[] { "ad-orender-config", config }
  };
  if (SpatialAtmosEnabled() && AtmosBridgeInstalled()) {
   options.Add(new[] { "ad", "orender" });
   options.Add(new[] { "audio-channels", "stereo" });
   spatialAtmosActive = true;
  } else if (SpatialAtmosEnabled()) {
   File.AppendAllText(DataFile("native.log"),
    "Sound X ligado, mas sem bridge; som normal." + Environment.NewLine);
  }
  foreach (string[] kv in options)
   if (Set(kv[0], kv[1]) < 0) {
    // Recusou a troca: o SX reflete o estado real (desligado). A
    // preferência salva fica, para tentar de novo na próxima abertura.
    if (kv[0] == "ad" || kv[0] == "audio-channels")
     spatialAtmosActive = false;
    File.AppendAllText(DataFile("native.log"),
     "Opcao Sound X recusada: " + kv[0] + Environment.NewLine);
   }
 }
 // Troca o decoder ao vivo e só confirma estado/setting se o mpv aceitar:
 // o comando é síncrono (mpv_command), então recusa volta como código < 0
 // em vez de o SX mostrar ligado com o som normal. Se recusar, restaura o
 // estado anterior, grava o estado real e devolve o aviso em `error`.
 bool TrySpatialAtmos(bool target, out string error) {
  error = null;
  string runtime = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime");
  if (target && (!File.Exists(Path.Combine(runtime, "orender.dll")) ||
      !AtmosBridgeInstalled())) {
   error = "Falta o componente Sound X (Configurações → Áudio)";
   return false;
  }
  if (mpv == IntPtr.Zero) {
   error = "O player ainda não está pronto para trocar o Sound X.";
   return false;
  }
  bool previous = spatialAtmosActive;
  int adCode = SendSync("set", "ad", target ? "orender" : "");
  int channelCode = adCode < 0 ? -1
   : SendSync("set", "audio-channels", target ? "stereo" : "auto-safe");
  if (adCode < 0 || channelCode < 0) {
   int restoreCode = SendSync("set", "ad", previous ? "orender" : "");
   SendSync("set", "audio-channels", previous ? "stereo" : "auto-safe");
   spatialAtmosActive = restoreCode >= 0 ? previous : Get("ad") == "orender";
   SaveSpatialAtmos(spatialAtmosActive);
   PublishSoundXState();
   try {
    File.AppendAllText(DataFile("native.log"),
     "Sound X recusado pelo mpv (ad=" + adCode + ", audio-channels=" +
     channelCode + "); estado real: " +
     (spatialAtmosActive ? "ligado" : "desligado") + Environment.NewLine);
   } catch { }
   error = "O mpv recusou a troca do Sound X; ele continua " +
    (spatialAtmosActive ? "ligado." : "desligado.");
   return false;
  }
  spatialAtmosActive = target;
  SaveSpatialAtmos(target);
  // Recarrega a faixa de áudio para o decoder novo assumir, mantendo
  // posição e pausa; legenda e velocidade não são tocadas.
  string aid = Get("aid");
  if (!string.IsNullOrEmpty(aid) && aid != "no") {
   double position = Number("time-pos");
   bool paused = Get("pause") == "yes";
   Send("set", "aid", "no");
   Send("set", "aid", aid);
   Send("seek", position.ToString(System.Globalization.CultureInfo.InvariantCulture),
    "absolute+exact");
   Send("set", "pause", paused ? "yes" : "no");
  }
  PublishSoundXState();
  return true;
 }
 // Configurações → Áudio: só mexe se o Daniel mudou o checkbox nesta
 // visita. Preferência antiga sem componente fica guardada (o SX já mostra
 // o estado real); mudança recusada volta para o estado real com aviso.
 bool ApplySpatialAtmosSetting(bool target, out string error) {
  error = null;
  if (target == SpatialAtmosEnabled()) return true;
  if (target == spatialAtmosActive) {
   SaveSpatialAtmos(target);
   PublishSoundXState();
   return true;
  }
  return TrySpatialAtmos(target, out error);
 }
 // Atalho de comparação: alterna o decoder ao vivo, sem fechar o Player.
 void ToggleSpatialAtmos() {
  bool target = !spatialAtmosActive;
  string error;
  if (!TrySpatialAtmos(target, out error)) {
   Send("show-text", error, "3000");
   return;
  }
  Send("show-text", target
   ? "Sound X ligado (desligue o DTS do fone)"
   : "Sound X desligado (religue o DTS do fone para comparar)", "3000");
 }
 // Clique duplo não baixa duas vezes: quem clicar de novo espera o mesmo
 // download em andamento. Fechar a janela de Configurações no meio não
 // cancela nem quebra: o componente termina de instalar e a UI confere
 // IsDisposed antes de tocar no label/botão.
 Task<string> atmosDownloadTask;
 Task<string> DownloadAtmosBridge() {
  if (atmosDownloadTask != null && !atmosDownloadTask.IsCompleted)
   return atmosDownloadTask;
  atmosDownloadTask = DownloadAtmosBridgeCore();
  return atmosDownloadTask;
 }
 async Task<string> DownloadAtmosBridgeCore() {
  string zip = Path.Combine(AtmosDir,
   "harletty-bridge." + System.Diagnostics.Process.GetCurrentProcess().Id +
   "." + Guid.NewGuid().ToString("N") + ".zip");
  var extracted = new List<string>();
  // Temporário de download interrompido (player fechado no meio) não fica
  // acumulando: limpa os com mais de um dia, sem tocar no de outra
  // instância que esteja baixando agora.
  try {
   foreach (string stale in Directory.GetFiles(AtmosDir, "harletty-bridge.*.zip"))
    if (File.GetLastWriteTimeUtc(stale) < DateTime.UtcNow.AddDays(-1))
     try { File.Delete(stale); } catch { }
  } catch { }
  try {
   ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
   using (var client = new WebClient()) {
    client.Headers["User-Agent"] = "FuaPlayer";
    Task download = client.DownloadFileTaskAsync(AtmosBridgeUrl, zip);
    // Sem timeout, rede travada deixava o botão "Baixando..." para sempre.
    if (await Task.WhenAny(download, Task.Delay(120000)) != download) {
     client.CancelAsync();
     try { await download; } catch { }
     throw new TimeoutException(
      "O download demorou demais e foi cancelado. Tente de novo.");
    }
    await download;
   }
   string digest;
   using (var sha = SHA256.Create())
   using (var stream = File.OpenRead(zip))
    digest = BitConverter.ToString(sha.ComputeHash(stream))
     .Replace("-", "").ToLowerInvariant();
   if (digest != AtmosBridgeSha256)
    throw new Exception("O arquivo baixado não confere com o oficial (SHA-256). Nada foi instalado.");
   // Extrai tudo para temporários primeiro; só troca os DLLs no fim, para
   // não deixar a bridge pela metade se algo falhar no meio.
   using (var archive = ZipFile.OpenRead(zip)) {
    foreach (string name in AtmosBridgeFiles) {
     ZipArchiveEntry entry = archive.GetEntry(name);
     if (entry == null) throw new Exception("Pacote sem " + name + ".");
     string temp = Path.Combine(AtmosDir, name + "." +
      System.Diagnostics.Process.GetCurrentProcess().Id + ".tmp");
     entry.ExtractToFile(temp, true);
     extracted.Add(temp);
    }
   }
   for (int i = 0; i < AtmosBridgeFiles.Length; i++) {
    string target = Path.Combine(AtmosDir, AtmosBridgeFiles[i]);
    if (File.Exists(target)) File.Replace(extracted[i], target, null);
    else File.Move(extracted[i], target);
   }
   extracted.Clear();
   return AtmosStatusText();
  } finally {
   foreach (string temp in extracted)
    try { if (File.Exists(temp)) File.Delete(temp); } catch { }
   try { if (File.Exists(zip)) File.Delete(zip); } catch { }
  }
 }
}
