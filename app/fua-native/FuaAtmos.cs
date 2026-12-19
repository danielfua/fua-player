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
   return "Componente Sound X instalado. Shift+O alterna durante o filme.";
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
  ShowSoundXBadge(target, target);
  Send("show-text", target
   ? "Sound X ligado (desligue o DTS do fone)"
   : "Sound X desligado (religue o DTS do fone para comparar)", "3000");
 }

 // Selo Sound X sobre o vídeo (overlay-add BGRA, id 64; 29/48/60-63 já
 // são usados pela interface Lua). Colorido e discreto no canto superior
 // direito enquanto ligado; branco por 3 s ao desligar, junto do aviso.
 // O BGRA é gerado da logo embutida e guardado na pasta de dados.
 System.Windows.Forms.Timer soundXBadgeTimer;
 bool soundXBadgeShown;
 string soundXBadgeKey = "";
 void RefreshSoundXBadge() {
  if (spatialAtmosActive) ShowSoundXBadge(true, true);
  else if (soundXBadgeShown && soundXBadgeKey.StartsWith("on"))
   HideSoundXBadge();
 }
 void HideSoundXBadge() {
  if (soundXBadgeShown && mpv != IntPtr.Zero) Send("overlay-remove", "64");
  soundXBadgeShown = false;
  soundXBadgeKey = "";
 }
 void ShowSoundXBadge(bool on, bool persistent) {
  try {
   if (mpv == IntPtr.Zero || libraryMode) return;
   int vw = video.Width, vh = video.Height;
   if (vw < 240 || vh < 140) return;
   Bitmap logo = SoundXLogoImage(on);
   int dw = Math.Max(110, Math.Min(200, vw / 7));
   int dh = Math.Max(1, dw * logo.Height / logo.Width);
   int x = vw - dw - 24, y = 20;
   string key = (on ? "on" : "off") + dw + "x" + dh + "@" + x + "," + y;
   if (key != soundXBadgeKey) {
    string file = DataFile("sound-x-badge-" + (on ? "on" : "off") +
     "-" + dw + "x" + dh + ".bgra");
    if (!File.Exists(file) || new FileInfo(file).Length != dw * dh * 4) {
     using (var badge = new Bitmap(dw, dh, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(badge)) {
       g.InterpolationMode =
        System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
       g.DrawImage(logo, 0, 0, dw, dh);
      }
      var bits = badge.LockBits(new Rectangle(0, 0, dw, dh),
       ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      byte[] raw = new byte[dw * dh * 4];
      for (int row = 0; row < dh; row++)
       Marshal.Copy(IntPtr.Add(bits.Scan0, row * bits.Stride),
        raw, row * dw * 4, dw * 4);
      badge.UnlockBits(bits);
      // mpv exige BGRA pré-multiplicado (mesmo cuidado do TitleArtwork).
      for (int i = 0; i < raw.Length; i += 4) {
       int alpha = raw[i + 3];
       for (int c = 0; c < 3; c++)
        raw[i + c] = (byte)((raw[i + c] * alpha + 127) / 255);
      }
      File.WriteAllBytes(file, raw);
     }
    }
    Send("overlay-add", "64", x.ToString(), y.ToString(), file, "0",
     "bgra", dw.ToString(), dh.ToString(), (dw * 4).ToString());
    soundXBadgeKey = key;
    soundXBadgeShown = true;
   }
   if (soundXBadgeTimer == null) {
    soundXBadgeTimer = new System.Windows.Forms.Timer();
    soundXBadgeTimer.Tick += (s, e) => {
     soundXBadgeTimer.Stop();
     if (!spatialAtmosActive) HideSoundXBadge();
    };
   }
   soundXBadgeTimer.Stop();
   if (!persistent) { soundXBadgeTimer.Interval = 3000; soundXBadgeTimer.Start(); }
  } catch { }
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
