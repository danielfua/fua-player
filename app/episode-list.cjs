const path=require('path'),crypto=require('crypto');
function canonicalFile(file){let value=String(file);if(/^file:\/\//i.test(value))try{value=require('url').fileURLToPath(value)}catch{}return path.resolve(value.replace(/^\\\\\?\\/,'')).normalize('NFC').toLowerCase()}
async function resolveEpisodeId(file){
 const media=require('./media.cjs'),canonical=canonicalFile(file);
 for(const item of await media.index()){
  const candidate=await media.resolveFile(item.id);
  if(candidate&&canonicalFile(candidate)===canonical)return item.id;
 }
 return null;
}
async function episodes(file,request=fetch,resolveId=resolveEpisodeId){
 let id=crypto.createHash('sha256').update(path.resolve(file)).digest('hex').slice(0,20);
 const response=await request('http://127.0.0.1:8780/api/shelf/library',{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Biblioteca indisponível');
 const library=await response.json();let group=library.titles.find(g=>g.type==='tv'&&g.items.some(i=>i.id===id));
 if(!group){id=await resolveId(file);group=library.titles.find(g=>g.type==='tv'&&g.items.some(i=>i.id===id))}
 if(!group)return {episodes:[]};
 const currentSeason=group.items.find(i=>i.id===id).season??1;
 const items=group.items.filter(i=>(i.season??1)===currentSeason);
 const seasons=[currentSeason],metadata=new Map();
 await Promise.all(seasons.map(async season=>{try{const r=await request('http://127.0.0.1:8780/api/shelf/'+group.key+'/season/'+season,{signal:AbortSignal.timeout(10000)});if(r.ok)metadata.set(season,(await r.json()).episodes||[])}catch{}}));
 return {episodes:items.map(item=>{const season=item.season??1,extra=metadata.get(season)?.find(e=>e.episode===item.episode);return {id:item.id,current:item.id===id,title:'E'+String(item.episode??0).padStart(2,'0')+' · '+(extra?.title||'Episódio '+(item.episode??'')),photo:extra?.still||null,position:item.position||0,watched:!!item.watched}})};
}
// Teto do cache de imagens de episódio em disco (antes crescia sem limite).
const limits={maxFiles:800,maxBytes:96*1024*1024,graceMs:120000,maxImageBytes:2*1024*1024};
function validImage(bytes){
 return bytes.length>=8&&bytes.length<=limits.maxImageBytes
  &&(bytes[0]===255&&bytes[1]===216||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
}
function cachedImageOk(imageFile){
 const fs=require('fs');
 try{
  const stat=fs.statSync(imageFile);
  if(stat.size<8||stat.size>limits.maxImageBytes)return false;
  const fd=fs.openSync(imageFile,'r');
  try{
   const head=Buffer.alloc(8);
   fs.readSync(fd,head,0,8,0);
   return head[0]===255&&head[1]===216||head.equals(Buffer.from([137,80,78,71,13,10,26,10]));
  }finally{fs.closeSync(fd)}
 }catch{return false}
}
// Apaga os mais antigos (mtime, atualizado a cada uso) até voltar ao teto,
// sem tocar nos recém-usados nem em arquivos muito recentes.
function trimCache(directory,keep=new Set()){
 const fs=require('fs');
 let names;
 try{names=fs.readdirSync(directory)}catch{return}
 const now=Date.now(),files=[];
 for(const name of names){
  if(!/^[a-f0-9]{20}-source\.jpg$/.test(name))continue;
  const file=path.join(directory,name);
  try{const stat=fs.statSync(file);files.push({file,size:stat.size,mtimeMs:stat.mtimeMs})}catch{}
 }
 let total=files.reduce((sum,f)=>sum+f.size,0),count=files.length;
 if(count<=limits.maxFiles&&total<=limits.maxBytes)return;
 files.sort((a,b)=>a.mtimeMs-b.mtimeMs);
 for(const f of files){
  if(count<=limits.maxFiles&&total<=limits.maxBytes)break;
  if(keep.has(f.file)||now-f.mtimeMs<limits.graceMs)continue;
  try{fs.unlinkSync(f.file);count--;total-=f.size}catch{}
 }
}
async function thumbnailImages(data,request=fetch){
 const fs=require('fs'),config=require('./app-config.cjs'),directory=config.file('episode-photo-cache');fs.mkdirSync(directory,{recursive:true});
 let cursor=0;
 const used=new Set();
 async function worker(){while(cursor<data.episodes.length){const item=data.episodes[cursor++];if(!/^[a-f0-9]{20}$/.test(item.id)||!item.photo)continue;try{
  const imageFile=path.join(directory,item.id+'-source.jpg');
  if(cachedImageOk(imageFile)){
   try{const now=new Date();fs.utimesSync(imageFile,now,now)}catch{} // marca uso p/ LRU
  }else{
   const url=new URL(item.photo);if(url.protocol!=='https:'||url.hostname!=='image.tmdb.org')continue;
   const r=await request(url,{signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)continue;
   const declared=Number(r.headers?.get?.('content-length'));
   if(declared>limits.maxImageBytes)continue;
   const bytes=Buffer.from(await r.arrayBuffer());
   if(!validImage(bytes))continue;
   const temporary=imageFile+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
   try{fs.writeFileSync(temporary,bytes);fs.renameSync(temporary,imageFile)}
   catch(e){try{fs.unlinkSync(temporary)}catch{}throw e}
  }
  item.imageFile=imageFile;
  used.add(imageFile);
 }catch{}}}
 await Promise.all(Array.from({length:Math.min(4,data.episodes.length)},worker));
 trimCache(directory,used);
 return data;
}
if(require.main===module)episodes(process.argv[2]||'').then(data=>process.argv[3]==='--images'?thumbnailImages(data):data).then(v=>console.log(JSON.stringify(v))).catch(()=>console.log('{"episodes":[]}'));
module.exports={episodes,canonicalFile,thumbnailImages,trimCache,limits};
