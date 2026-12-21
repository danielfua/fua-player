using System;
using System.Globalization;
using NAudio.CoreAudioApi;

partial class FuaNative {
 double systemVolume=100;
 bool systemMuted;
 bool systemVolumeAvailable;

 DateTime lastVolumeSync=DateTime.MinValue,lastVolumeSent=DateTime.MinValue;
 double sentVolume=-1;bool sentMuted;
 // O tick de 200 ms chamava isto sempre: enumerador COM novo + mensagem
 // para a UI mesmo sem mudança. Agora lê no máximo 1x/s (mudança feita no
 // Windows aparece em até 1 s; ajuste pelo próprio player força a leitura)
 // e só avisa a UI quando muda, com um reenvio a cada 5 s para a UI que
 // acabou de carregar não ficar sem o valor inicial.
 void SyncSystemVolume(bool force=false){
  DateTime now=DateTime.UtcNow;
  if(!force&&(now-lastVolumeSync).TotalMilliseconds<900)return;
  lastVolumeSync=now;
  try{
   using(var enumerator=new MMDeviceEnumerator())
   using(var device=enumerator.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia)){
    systemVolume=device.AudioEndpointVolume.MasterVolumeLevelScalar*100.0;
    systemMuted=device.AudioEndpointVolume.Mute;
    systemVolumeAvailable=true;
   }
  }catch{systemVolumeAvailable=false;}
  if(mpv!=IntPtr.Zero&&(force||Math.Abs(systemVolume-sentVolume)>0.01||systemMuted!=sentMuted||(now-lastVolumeSent).TotalSeconds>=5)){
   sentVolume=systemVolume;sentMuted=systemMuted;lastVolumeSent=now;
   Send("script-message","fua-system-volume",systemVolume.ToString(CultureInfo.InvariantCulture),systemMuted?"yes":"no");
  }
 }
 bool SetSystemVolume(double? volume,bool? mute){
  try{
   using(var enumerator=new MMDeviceEnumerator())
   using(var device=enumerator.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia)){
    if(volume.HasValue)device.AudioEndpointVolume.MasterVolumeLevelScalar=(float)(Math.Max(0,Math.Min(100,volume.Value))/100);
    if(mute.HasValue)device.AudioEndpointVolume.Mute=mute.Value;
   }
   SyncSystemVolume(true);
   return true;
  }catch{lastError="Não foi possível ajustar o volume do Windows.";return false;}
 }
 bool HandleSystemVolume(string[] args){
  if(args.Length<2)return false;
  if(args[0]=="set"&&args.Length>=3&&args[1]=="volume"){
   double value;
   if(double.TryParse(args[2],NumberStyles.Float,CultureInfo.InvariantCulture,out value))
    SetSystemVolume(value,null);
   return true;
  }
  if(args[1]=="mute"){
   if(args[0]=="cycle"){SyncSystemVolume(true);SetSystemVolume(null,!systemMuted);return true;}
   if(args[0]=="set"&&args.Length>=3){SetSystemVolume(null,args[2]=="yes");return true;}
  }
  return false;
 }
}
