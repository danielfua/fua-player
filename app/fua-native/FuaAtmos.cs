using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Threading.Tasks;

// Atmos espacial no fone (experimental), via libmpv-omniphony + orender.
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
 bool AtmosBridgeInstalled() {
  foreach (string name in AtmosBridgeFiles)
   if (!File.Exists(Path.Combine(AtmosDir, name))) return false;
  return true;
 }
 string AtmosStatusText() {
  if (AtmosBridgeInstalled())
   return "Componente Atmos instalado. Vale ao reabrir o Player.";
  return "Falta o componente Atmos (bridge Dolby). Sem ele, o som fica como hoje.";
 }
 // Chamado antes do mpv_initialize. Só liga o caminho espacial quando a
 // opção está ativa E a bridge existe; caso contrário não toca em nada,
 // para não forçar estéreo numa faixa 5.1/7.1 sem o efeito.
 void ApplySpatialAtmos() {
  if (!SpatialAtmosEnabled()) return;
  string runtime = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime");
  string orender = Path.Combine(runtime, "orender.dll");
  if (!File.Exists(orender) || !AtmosBridgeInstalled()) {
   File.AppendAllText(DataFile("native.log"),
    "Atmos espacial ligado, mas sem orender/bridge; som normal." + Environment.NewLine);
   return;
  }
  string config = Path.Combine(AtmosDir, "config.yaml");
  File.WriteAllText(config,
   "render:\r\n  binaural:\r\n    output_mode: binaural\r\n");
  var options = new[] {
   new[] { "ad", "orender" },
   new[] { "ad-orender-library", orender },
   new[] { "ad-orender-bridge-path", AtmosDir },
   new[] { "ad-orender-config", config },
   new[] { "audio-channels", "stereo" }
  };
  foreach (string[] kv in options)
   if (Set(kv[0], kv[1]) < 0)
    File.AppendAllText(DataFile("native.log"),
     "Opcao Atmos recusada: " + kv[0] + Environment.NewLine);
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
