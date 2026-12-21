const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
const config=require('./app-config.cjs');
const video=/\.(mkv|mp4|avi|mov|m4v|webm|ts)$/i;
const bridge=require('./fua-native/bridge.cjs');
let entries=new Map(),active=null,lastError='',busy=false,lastSave=0;
const escapeXml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const unescape=s=>s.replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
// Temp único por processo e por escrita: duas gravações simultâneas nunca
// dividem o mesmo temporário, e o rename troca o arquivo de uma vez só.
function atomicWriteSync(target,data,options){
 const temp=target+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
 try{fs.writeFileSync(temp,data,options);fs.renameSync(temp,target)}
 catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
}
function metaFiles(file){const dir=path.dirname(file),prefix='.'+path.basename(file)+'.';return fs.readdirSync(dir).filter(n=>n.startsWith(prefix)&&/^\d+\.archos\.resume\.xml$/.test(n.slice(prefix.length))).map(n=>path.join(dir,n))}
function parseResumeXml(xml,file){
 if(!xml.includes('<network_database>'))return null;
 const values={};
 for(const m of xml.matchAll(/<([a-z_]+)>([^<]*)<\/\1>/g))values[m[1]]=unescape(m[2]);
 return values.path===path.basename(file)?values:null;
}
function readResume(file){
 let latest=null;
 for(const sidecar of metaFiles(file)){
  try{
   const values=parseResumeXml(fs.readFileSync(sidecar,'utf8'),file);
   if(!values)continue;
   const mtime=fs.statSync(sidecar).mtimeMs;
   if(!latest||mtime>latest.mtime)latest={values,sidecar,mtime};
  }catch{}
 }
 return latest;
}
// Limita quantas operações de disco rodam ao mesmo tempo durante a varredura.
function limiter(max){
 let running=0;const waiters=[];
 return async fn=>{
  if(running>=max)await new Promise(resolve=>waiters.push(resolve));else running++;
  try{return await fn()}
  finally{const next=waiters.shift();if(next)next();else running--}
 };
}
// Varredura assíncrona da biblioteca: não trava o servidor em pastas grandes
// ou lentas (rede/USB). A resposta e a ordenação são as mesmas de antes.
async function scanLibrary(roots){
 const found=new Map(),dirMtimes=new Map(),sidecars=new Map();
 const limit=limiter(8);
 async function visit(dir,root,category){
  let listing;
  try{listing=await limit(()=>fsp.readdir(dir,{withFileTypes:true}))}
  catch{dirMtimes.set(dir,null);return}
  try{dirMtimes.set(dir,(await fsp.stat(dir)).mtimeMs)}catch{dirMtimes.set(dir,null)}
  const subdirs=[],resumes=[];
  for(const item of listing){
   if(item.isSymbolicLink())continue;
   const file=path.join(dir,item.name);
   if(item.isDirectory())subdirs.push(file);
   else{
    if(/^\..+\.\d+\.archos\.resume\.xml$/.test(item.name))resumes.push(item.name);
    if(video.test(item.name)){
     const id=crypto.createHash('sha256').update(file).digest('hex').slice(0,20);
     found.set(id,{id,file,name:item.name,group:path.relative(root,path.dirname(file))||path.basename(root),category});
    }
   }
  }
  if(resumes.length)sidecars.set(dir,resumes);
  await Promise.all(subdirs.map(sub=>visit(sub,root,category)));
 }
 await Promise.all(roots.map(root=>visit(root.path,root.path,root.category)));
 // Os sidecars já foram listados na varredura; aqui só lê os de cada vídeo.
 const readLimit=limiter(16);
 async function resumeFor(entry){
  const dir=path.dirname(entry.file),prefix='.'+entry.name+'.';
  const candidates=(sidecars.get(dir)||[]).filter(n=>n.startsWith(prefix)&&/^\d+\.archos\.resume\.xml$/.test(n.slice(prefix.length)));
  let latest=null;
  await Promise.all(candidates.map(name=>readLimit(async()=>{
   const sidecar=path.join(dir,name);
   try{
    const values=parseResumeXml(await fsp.readFile(sidecar,'utf8'),entry.file);
    if(!values)return;
    const mtime=(await fsp.stat(sidecar)).mtimeMs;
    if(!latest||mtime>latest.mtime)latest={values,sidecar,mtime};
   }catch{}
  })));
  return latest;
 }
 const videos=await Promise.all([...found.values()].map(async entry=>{
  const resume=await resumeFor(entry),value=Number(resume?.values.last_position??0);
  return {id:entry.id,name:entry.name,group:entry.group,category:entry.category,position:Math.max(0,value),watched:value===-2,updated:resume?.mtime??0};
 }));
 videos.sort((a,b)=>b.updated-a.updated||a.group.localeCompare(b.group)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 return {found,videos,dirMtimes};
}
// Cache curto da varredura: pedidos repetidos (a tela recarrega a cada 20s)
// reaproveitam o resultado. Vencido o TTL, só revarre se o mtime de alguma
// pasta mudou, se alguma pasta estava ilegível ou se o cache ficou velho
// demais (sidecar editado no lugar, sem mudar a pasta, aparece em até 60s).
let indexCache=null,indexJob=null,indexGeneration=0,indexTtlMs=5000,indexMaxAgeMs=60000;
function invalidateIndex(){indexGeneration++;indexCache=null}
async function rescan(roots,signature){
 const generation=indexGeneration;
 const {found,videos,dirMtimes}=await scanLibrary(roots);
 entries=found;
 // Se algo invalidou no meio da varredura (ex.: progresso gravado), o
 // resultado pode estar velho: entrega, mas não guarda no cache.
 if(generation===indexGeneration)indexCache={at:Date.now(),bornAt:Date.now(),signature,videos,dirMtimes};
 return videos;
}
function index(){
 if(indexJob)return indexJob; // pedidos simultâneos dividem a mesma varredura
 const roots=config.settings().folders;
 const signature=roots.map(r=>r.category+'\0'+r.path).join('\n');
 const cached=indexCache;
 let job;
 if(cached&&cached.signature===signature&&Date.now()-cached.bornAt<indexMaxAgeMs){
  if(Date.now()-cached.at<indexTtlMs)return Promise.resolve(cached.videos);
  job=(async()=>{
   const limit=limiter(16);
   let unchanged=true;
   await Promise.all([...cached.dirMtimes].map(([dir,mtime])=>limit(async()=>{
    if(mtime===null){unchanged=false;return}
    try{if((await fsp.stat(dir)).mtimeMs!==mtime)unchanged=false}
    catch{unchanged=false}
   })));
   if(unchanged&&indexCache===cached){cached.at=Date.now();return cached.videos}
   return rescan(roots,signature);
  })();
 }else job=rescan(roots,signature);
 indexJob=job;
 const clear=()=>{if(indexJob===job)indexJob=null};
 job.then(clear,clear);
 return job;
}
async function status(){return bridge.status()}
function positionString(ms){const seconds=Math.max(0,Math.floor(ms/1000));return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}
// O salvamento periódico só arma com reprodução ativa; sem vídeo aberto,
// nenhum timer fica acordando o processo a cada 3s.
let saveTimer=null;
function armSaveTimer(){
 if(saveTimer||!active)return;
 saveTimer=setTimeout(()=>{saveTimer=null;save().catch(()=>{}).finally(armSaveTimer)},3000);
 saveTimer.unref?.();
}
function disarmSaveTimer(){if(saveTimer){clearTimeout(saveTimer);saveTimer=null}}
async function open(id){
 let entry=entries.get(id);
 if(!entry){await index();entry=entries.get(id)}
 if(!entry)throw Error('Vídeo não encontrado');
 await save(true);
 const resume=readResume(entry.file),pos=Math.max(0,Number(resume?.values.last_position??0));
 active=null;lastError='';
 await bridge.open(entry.file,pos);
 active={entry,started:Date.now(),lastOwnWrite:Date.now(),initial:resume?.mtime??0,lastPosition:pos};
 armSaveTimer();
 return {name:entry.name,resume:pos};
}
function writeResume(file,position,duration){
 const prior=readResume(file),values={...(prior?.values??{})};
 const watched=duration>0&&position>=Math.max(duration*.95,duration-30000);
 values.path=path.basename(file);
 values.last_position=watched?-2:Math.max(0,Math.round(position));
 values.last_time_played=Math.floor(Date.now()/1000);
 const percent=watched?100:Math.min(99,Math.max(0,Math.floor(position/duration*100)||0));
 const target=path.join(path.dirname(file),'.'+path.basename(file)+'.'+percent+'.archos.resume.xml');
 const oldFiles=metaFiles(file);
 for(const old of oldFiles){
  const backup=path.join(config.file('sync-backups'),crypto.createHash('sha256').update(old).digest('hex')+'.xml');
  if(!fs.existsSync(backup)){
   const temp=backup+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
   try{fs.copyFileSync(old,temp);fs.renameSync(temp,backup)}
   catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
  }
 }
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n<!-- Archos MediaCenter metadata -->\n<network_database>\n'
  +Object.entries(values).map(([k,v])=>'  <'+k+'>'+escapeXml(v)+'</'+k+'>').join('\n')
  +'\n</network_database>\n';
 atomicWriteSync(target,xml);
 for(const old of oldFiles)if(old!==target)fs.unlinkSync(old);
 invalidateIndex();
 return {target,watched};
}
async function save(force=false){
 if(force&&busy){while(busy)await new Promise(resolve=>setTimeout(resolve,20))}
 if(busy||!active)return;
 busy=true;
 try{
  const s=await status();
  if(path.resolve(s.filepath||'.').toLowerCase()!==active.entry.file.toLowerCase())return;
  const pos=Number(s.position),duration=Number(s.duration);
  if(!Number.isFinite(pos)||!Number.isFinite(duration)||duration<=0||pos<0||(!force&&(Date.now()-active.started<5000||pos<1000)))return;
  if(pos===active.lastPosition&&Date.now()-lastSave<30000)return;
  const external=readResume(active.entry.file);
  if(external&&external.mtime>active.lastOwnWrite+1000){
   lastError='A TV gravou um progresso mais recente; o PC não o sobrescreveu.';
   active=null;disarmSaveTimer();return;
  }
  writeResume(active.entry.file,pos,duration);
  active.lastOwnWrite=Date.now();active.lastPosition=pos;lastSave=Date.now();
 }catch(e){lastError=e.message}
 finally{busy=false}
}
async function api(req,res,url){
 if(!url.pathname.startsWith('/api/'))return false;
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 const reply=(code,obj)=>{if(res.writableEnded)return;res.writeHead(code);res.end(JSON.stringify(obj))};
 try{
  if(url.pathname==='/api/library'&&req.method==='GET'){
   reply(200,{videos:await index(),status:active?.entry.name||null,error:lastError});
   return true;
  }
  if(url.pathname==='/api/play'&&req.method==='POST'){
   if(!['http://127.0.0.1:8766','http://127.0.0.1:8767','http://127.0.0.1:8768','http://127.0.0.1:8769','http://127.0.0.1:8780','http://127.0.0.1:'+(process.env.FUA_PORT||'8780')].includes(req.headers.origin)||!req.headers['content-type']?.startsWith('application/json')){
    reply(403,{error:'Origem não autorizada'});return true;
   }
   let body='';
   for await(const chunk of req){body+=chunk;if(body.length>2048)throw Error('Pedido muito grande')}
   reply(200,await open(JSON.parse(body).id));
   return true;
  }
  reply(404,{error:'Rota inexistente'});
 }catch(e){reply(500,{error:e.message})}
 return true;
}
async function resolveFile(id){
 let entry=entries.get(id);
 if(!entry){await index();entry=entries.get(id)}
 return entry?.file||null;
}
module.exports={
 flush:()=>save(true),
 resetSession:()=>{active=null;disarmSaveTimer()},
 resolveFile,api,index,readResume,writeResume,positionString,
 _setIndexTtlMsForTest:ms=>{indexTtlMs=ms;indexMaxAgeMs=ms*20},
};
