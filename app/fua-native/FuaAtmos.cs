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
   var values = json.Deserialize<Dictionary<string, object>>(
    File.ReadAllText(DataFile("audio-settings.json")));
   return values.ContainsKey("spatialAtmos") && Convert.ToBoolean(values["spatialAtmos"]);
  } catch { return false; }
 }
 void SaveSpatialAtmos(bool enabled) {
  File.WriteAllText(DataFile("audio-settings.json"),
   json.Serialize(new Dictionary<string, object> { { "spatialAtmos", enabled } }));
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
  File.WriteAllText(config,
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
   if (Set(kv[0], kv[1]) < 0)
    File.AppendAllText(DataFile("native.log"),
     "Opcao Sound X recusada: " + kv[0] + Environment.NewLine);
 }
 // Atalho de comparação: alterna o decoder ao vivo, sem fechar o Player.
 void ToggleSpatialAtmos() {
  bool target = !spatialAtmosActive;
  string runtime = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime");
  if (target && (!File.Exists(Path.Combine(runtime, "orender.dll")) ||
      !AtmosBridgeInstalled())) {
   Send("show-text", "Falta o componente Sound X (Configurações → Áudio)", "3000");
   return;
  }
  spatialAtmosActive = target;
  SaveSpatialAtmos(target);
  Send("set", "ad", target ? "orender" : "");
  Send("set", "audio-channels", target ? "stereo" : "auto-safe");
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
  Send("show-text", target
   ? "Sound X ligado (desligue o DTS do fone)"
   : "Sound X desligado (religue o DTS do fone para comparar)", "3000");
 }
 async Task<string> DownloadAtmosBridge() {
  string zip = Path.Combine(AtmosDir, "harletty-bridge.zip");
  ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
  using (var client = new WebClient()) {
   client.Headers["User-Agent"] = "FuaPlayer";
   await client.DownloadFileTaskAsync(AtmosBridgeUrl, zip);
  }
  string digest;
  using (var sha = SHA256.Create())
  using (var stream = File.OpenRead(zip))
   digest = BitConverter.ToString(sha.ComputeHash(stream))
    .Replace("-", "").ToLowerInvariant();
  if (digest != AtmosBridgeSha256) {
   File.Delete(zip);
   throw new Exception("O arquivo baixado não confere com o oficial (SHA-256). Nada foi instalado.");
  }
  using (var archive = ZipFile.OpenRead(zip)) {
   foreach (string name in AtmosBridgeFiles) {
    ZipArchiveEntry entry = archive.GetEntry(name);
    if (entry == null) throw new Exception("Pacote sem " + name + ".");
    entry.ExtractToFile(Path.Combine(AtmosDir, name), true);
   }
  }
  File.Delete(zip);
  return AtmosStatusText();
 }
}
