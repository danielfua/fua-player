using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Windows.Forms;

// Equalizador gráfico de 10 bandas (31 Hz a 16 kHz, ±12 dB), aplicado
// ao vivo pelo filtro equalizer nativo do mpv em cadeia, depois
// da renderização espacial: vale com Sound X ligado ou desligado e não
// quebra o binaural. Tudo flat = nenhum filtro, caminho de áudio intacto.
// Os ganhos persistem em audio-settings.json junto do Sound X.
partial class FuaNative {
 static readonly int[] EqFrequencies = { 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 };
 static readonly string[] EqPresetNames = { "Flat", "Voz / diálogo", "Cinema", "Graves", "Agudos" };
 static readonly int[][] EqPresets = {
  new[] { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 },
  new[] { -4, -3, -2, -1, 1, 3, 4, 3, 1, 0 },
  new[] { 4, 3, 2, 0, -1, 0, 1, 2, 3, 2 },
  new[] { 6, 5, 4, 2, 0, 0, 0, 0, 0, 0 },
  new[] { 0, 0, 0, 0, 0, 1, 2, 4, 5, 6 }
 };
 Dictionary<string, object> AudioSettings() {
  try {
   return json.Deserialize<Dictionary<string, object>>(
    File.ReadAllText(DataFile("audio-settings.json")))
    ?? new Dictionary<string, object>();
  } catch { return new Dictionary<string, object>(); }
 }
 void SaveAudioSettings(Dictionary<string, object> values) {
  WriteTextAtomic(DataFile("audio-settings.json"), json.Serialize(values));
 }
 int[] EqualizerGains() {
  var gains = new int[EqFrequencies.Length];
  try {
   var values = AudioSettings();
   if (values.ContainsKey("equalizer")) {
    var saved = values["equalizer"] as System.Collections.IEnumerable;
    int i = 0;
    if (saved != null)
     foreach (object item in saved) {
      if (i >= gains.Length) break;
      gains[i++] = Math.Max(-12, Math.Min(12, Convert.ToInt32(item)));
     }
   }
  } catch { }
  return gains;
 }
 void SaveEqualizerGains(int[] gains) {
  var values = AudioSettings();
  values["equalizer"] = gains;
  SaveAudioSettings(values);
 }
 string EqualizerFilter(int[] gains) {
  var parts = new List<string>();
  for (int i = 0; i < EqFrequencies.Length; i++)
   if (gains[i] != 0)
    parts.Add("equalizer=f=" + EqFrequencies[i] +
     ":width_type=o:w=1:g=" + gains[i].ToString(CultureInfo.InvariantCulture));
  if (parts.Count == 0) return "";
  return string.Join(",", parts.ToArray());
 }
 void ApplyEqualizer(int[] gains) {
  if (mpv == IntPtr.Zero) return;
  Send("set", "af", EqualizerFilter(gains));
 }
 void LoadEqualizer() { ApplyEqualizer(EqualizerGains()); }

 // Painel do equalizador para Configurações → Áudio (completo e Lite):
 // sliders verticais por banda, presets e botão Flat. Aplica ao vivo a
 // cada mexida e persiste; devolve ação para reaplicar no Salvar.
 Action BuildEqualizerPanel(Control parent, float scale, Color surface, Color muted, Color accent, Point location) {
  int[] gains = EqualizerGains();
  var panel = new Panel {
   Width = (int)(500 * scale), Height = (int)(252 * scale),
   Margin = new Padding(0, (int)(16 * scale), 0, 0), Location = location
  };
  parent.Controls.Add(panel);
  panel.Controls.Add(new Label {
   Text = "Equalizador", AutoSize = true,
   Font = new Font("Segoe UI", 11, FontStyle.Bold),
   ForeColor = Color.White, Location = new Point(0, 0)
  });
  panel.Controls.Add(new Label {
   Text = "Vale com o Sound X ligado ou desligado. Flat = som original.",
   AutoSize = true, ForeColor = muted,
   Location = new Point(0, (int)(24 * scale))
  });
  // Som ao vivo a cada mexida, mas a gravação espera o slider parar
  // (debounce): sem isso cada tick do slider reescrevia o JSON inteiro.
  var saveTimer = new System.Windows.Forms.Timer { Interval = 400 };
  bool savePending = false;
  Action flushSave = () => {
   saveTimer.Stop();
   if (!savePending) return;
   savePending = false;
   SaveEqualizerGains(gains);
  };
  Action scheduleSave = () => {
   savePending = true;
   saveTimer.Stop();
   saveTimer.Start();
  };
  saveTimer.Tick += (s, e) => flushSave();
  panel.Disposed += (s, e) => { flushSave(); saveTimer.Dispose(); };
  var sliders = new TrackBar[EqFrequencies.Length];
  var valueLabels = new Label[EqFrequencies.Length];
  bool updating = false;
  Action refresh = () => {
   updating = true;
   for (int i = 0; i < sliders.Length; i++) {
    sliders[i].Value = gains[i]; // TrackBar vertical: máximo em cima
    valueLabels[i].Text = (gains[i] > 0 ? "+" : "") + gains[i];
   }
   updating = false;
  };
  for (int i = 0; i < EqFrequencies.Length; i++) {
   int index = i;
   int x = (int)((8 + i * 49) * scale);
   var value = new Label {
    Width = (int)(44 * scale), TextAlign = ContentAlignment.MiddleCenter,
    ForeColor = accent, Location = new Point(x - (int)(4 * scale), (int)(48 * scale))
   };
   valueLabels[i] = value;
   panel.Controls.Add(value);
   var slider = new TrackBar {
    Orientation = Orientation.Vertical, Minimum = -12, Maximum = 12,
    TickFrequency = 6, SmallChange = 1, LargeChange = 3,
    Width = (int)(36 * scale), Height = (int)(120 * scale),
    Location = new Point(x, (int)(68 * scale)),
    BackColor = surface
   };
   slider.ValueChanged += (s, e) => {
    if (updating) return;
    gains[index] = slider.Value;
    valueLabels[index].Text = (gains[index] > 0 ? "+" : "") + gains[index];
    ApplyEqualizer(gains);
    scheduleSave();
   };
   sliders[i] = slider;
   panel.Controls.Add(slider);
   string freq = EqFrequencies[i] >= 1000
    ? (EqFrequencies[i] / 1000) + "k" : EqFrequencies[i].ToString();
   panel.Controls.Add(new Label {
    Text = freq, Width = (int)(44 * scale),
    TextAlign = ContentAlignment.MiddleCenter, ForeColor = muted,
    Location = new Point(x - (int)(4 * scale), (int)(192 * scale))
   });
  }
  var presetRow = new FlowLayoutPanel {
   Location = new Point(0, (int)(216 * scale)),
   Width = (int)(500 * scale), Height = (int)(36 * scale),
   WrapContents = false
  };
  panel.Controls.Add(presetRow);
  for (int i = 0; i < EqPresetNames.Length; i++) {
   int preset = i;
   var button = new SettingsButton {
    Text = EqPresetNames[i], AutoSize = true, Height = (int)(32 * scale),
    FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(26, 42, 58),
    ForeColor = Color.White,
    Padding = new Padding((int)(8 * scale), (int)(4 * scale), (int)(8 * scale), (int)(4 * scale)),
    Margin = new Padding(0, 0, (int)(6 * scale), 0)
   };
   button.FlatAppearance.BorderSize = 0;
   button.FlatAppearance.MouseOverBackColor = Color.FromArgb(39, 66, 89);
   button.Click += (s, e) => {
    Array.Copy(EqPresets[preset], gains, gains.Length);
    refresh();
    ApplyEqualizer(gains);
    scheduleSave();
   };
   presetRow.Controls.Add(button);
  }
  refresh();
  return () => { ApplyEqualizer(gains); savePending = true; flushSave(); };
 }
}
