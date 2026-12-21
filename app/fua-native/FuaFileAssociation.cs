using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

// Registro de associação de arquivos de vídeo, por usuário (HKCU, sem admin).
// Sem isso o Windows não conhece o Fua (app portátil, sem instalador) e ele
// não aparece como opção em "Abrir com" nem em Configurações > Aplicativos
// padrão — o Daniel não conseguia escolher o Fua como padrão pra .mkv.
//
// NÃO escrevemos UserChoice: o padrão é protegido por hash no Windows 10/11
// e quem escolhe é o usuário. Aqui só fazemos o Fua APARECER como opção
// escolhível. Registrar a cada abertura mantém o caminho certo se a pasta
// do player mudar de lugar.
static class FuaFileAssociation {
 // Extensões que o player toca (media.cjs + formatos comuns do mpv).
 static readonly string[] Extensions = {
  ".mkv", ".mp4", ".avi", ".mov", ".m4v", ".webm", ".ts", ".m2ts",
  ".wmv", ".mpg", ".mpeg", ".flv", ".3gp", ".ogv", ".vob", ".divx"
 };

 [DllImport("shell32.dll")]
 static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);
 const int SHCNE_ASSOCCHANGED = 0x08000000;
 const uint SHCNF_IDLIST = 0x0000;

 public static void Register(string exePath, string appName, string progId) {
  try {
   if (string.IsNullOrEmpty(exePath) || !File.Exists(exePath)) return;
   exePath = Path.GetFullPath(exePath);
   string command = "\"" + exePath + "\" \"%1\"";
   string icon = "\"" + exePath + "\",0";
   string exeName = Path.GetFileName(exePath);

   using (RegistryKey classes = Registry.CurrentUser.CreateSubKey(@"Software\Classes")) {
    // ProgID próprio: nome amigável, ícone e comando de abertura.
    using (RegistryKey prog = classes.CreateSubKey(progId)) {
     prog.SetValue("", "Arquivo de vídeo");
     prog.SetValue("FriendlyTypeName", appName + " Video");
     using (RegistryKey defIcon = prog.CreateSubKey("DefaultIcon")) defIcon.SetValue("", icon);
     using (RegistryKey open = prog.CreateSubKey(@"shell\open")) {
      open.SetValue("FriendlyAppName", appName);
      using (RegistryKey cmd = open.CreateSubKey("command")) cmd.SetValue("", command);
     }
    }
    // Applications\<exe>: faz o Fua aparecer na lista "Abrir com".
    using (RegistryKey app = classes.CreateSubKey(@"Applications\" + exeName)) {
     app.SetValue("FriendlyAppName", appName);
     using (RegistryKey defIcon = app.CreateSubKey("DefaultIcon")) defIcon.SetValue("", icon);
     using (RegistryKey open = app.CreateSubKey(@"shell\open")) {
      open.SetValue("FriendlyAppName", appName);
      using (RegistryKey cmd = open.CreateSubKey("command")) cmd.SetValue("", command);
     }
     using (RegistryKey supported = app.CreateSubKey("SupportedTypes"))
      foreach (string ext in Extensions) supported.SetValue(ext, "");
    }
    // OpenWithProgids por extensão: lista o Fua entre as opções de cada
    // formato, sem tocar no padrão atual (UserChoice fica intacto).
    foreach (string ext in Extensions)
     using (RegistryKey openWith = classes.CreateSubKey(ext + @"\OpenWithProgids"))
      openWith.SetValue(progId, "");
   }

   // Capabilities + RegisteredApplications: faz o Fua aparecer em
   // Configurações > Aplicativos > Aplicativos padrão.
   string capabilitiesPath = @"Software\" + progId.Replace(".", "") + @"\Capabilities";
   using (RegistryKey capabilities = Registry.CurrentUser.CreateSubKey(capabilitiesPath)) {
    capabilities.SetValue("ApplicationName", appName);
    capabilities.SetValue("ApplicationDescription", "Player de filmes e séries com Sound X");
    capabilities.SetValue("ApplicationIcon", icon);
    using (RegistryKey associations = capabilities.CreateSubKey("FileAssociations"))
     foreach (string ext in Extensions) associations.SetValue(ext, progId);
   }
   using (RegistryKey registered = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications"))
    registered.SetValue(appName, capabilitiesPath);

   // Avisa o Explorer pra reler as associações sem precisar reiniciar.
   SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero);
  } catch {
   // Associação é conveniência: se o registro falhar, o player abre igual.
  }
 }
}
