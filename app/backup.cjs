const fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto'),config=require('./app-config.cjs');
const names=['preview-settings.json','settings.json','keyboard-shortcuts.json','player-settings.json','library-metadata.json','library-enrichment.json'];
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
function folders(){return config.settings().folders}
// Temp único por processo e por escrita + rename: nunca deixa arquivo
// truncado no destino, nem colide com outra gravação simultânea.
function atomicWriteSync(target,data,options){
 const temp=target+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
 try{fs.writeFileSync(temp,data,options);fs.renameSync(temp,target)}
 catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
}
function limiter(max){
 let running=0;const waiters=[];
 return async fn=>{
  if(running>=max)await new Promise(resolve=>waiters.push(resolve));else running++;
  try{return await fn()}
  finally{const next=waiters.shift();if(next)next();else running--}
 };
}
// Varredura assíncrona dos sidecars de progresso, com concorrência limitada:
// exportar/restaurar não trava o processo em pastas grandes ou lentas.
async function progress(){
 const roots=folders(),result=[],limit=limiter(8);
 async function visit(dir,root,rootIndex){
  let entries;
  try{entries=await limit(()=>fsp.readdir(dir,{withFileTypes:true}))}catch{return}
  const subdirs=[],sidecars=[];
  for(const entry of entries){
   if(entry.isSymbolicLink())continue;
   const file=path.join(dir,entry.name);
   if(entry.isDirectory())subdirs.push(file);
   else if(/^\..+\.\d+\.archos\.resume\.xml$/.test(entry.name))sidecars.push(file);
  }
  await Promise.all([
   ...subdirs.map(sub=>visit(sub,root,rootIndex)),
   ...sidecars.map(file=>limit(async()=>{
    try{
     const xml=await fsp.readFile(file,'utf8');
     if(xml.length<65536&&xml.includes('<network_database>'))
      result.push({rootIndex,root:root.path,category:root.category,relative:path.relative(root.path,file),xml,mtime:(await fsp.stat(file)).mtimeMs});
    }catch{}
   })),
  ]);
 }
 await Promise.all(roots.map((root,i)=>visit(root.path,root,i)));
 // Ordem determinística (antes dependia da ordem de leitura do disco).
 result.sort((a,b)=>a.rootIndex-b.rootIndex||a.relative.localeCompare(b.relative));
 return result.map(({rootIndex,...item})=>item);
}
async function create(includeSecrets=false){
 const files={};
 for(const name of [...names,...(includeSecrets?['tmdb-secret.json','omdb-secret.json']:[])]){
  try{files[name]=JSON.parse(await fsp.readFile(config.file(name),'utf8'))}catch{}
 }
 try{
  const dir=config.file('external-history'),limit=limiter(16);
  const entries=(await fsp.readdir(dir)).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).slice(0,10000);
  const loaded=await Promise.all(entries.map(name=>limit(async()=>{
   try{return {name,value:JSON.parse(await fsp.readFile(path.join(dir,name),'utf8'))}}
   catch{return null}
  })));
  files['external-history.json']=loaded.filter(Boolean);
 }catch{}
 return {format:'fua-player-backup',version:1,createdAt:new Date().toISOString(),includesSecrets:includeSecrets,files,progress:await progress()};
}
async function exportBackup(destination,includeSecrets=false){
 const data=await create(includeSecrets);
 fs.mkdirSync(path.dirname(destination),{recursive:true});
 atomicWriteSync(destination,JSON.stringify(data,null,2),{encoding:'utf8',mode:0o600});
 return {file:destination,preferences:Object.keys(data.files).length,progress:data.progress.length};
}
function loadBackup(source){
 const stat=fs.statSync(source);
 if(stat.size>25*1024*1024)throw Error('Backup maior que o limite de 25 MB.');
 const data=JSON.parse(fs.readFileSync(source,'utf8'));
 if(data.format!=='fua-player-backup'||data.version!==1||!data.files||!Array.isArray(data.progress)||data.progress.length>100000)
  throw Error('Formato de backup não reconhecido.');
 return data;
}
async function restoreBackup(source){
 const data=loadBackup(source);
 const before=config.file(path.join('backups','antes-de-restaurar-'+stamp()+'.fua-backup.json'));
 await exportBackup(before,false);
 const allowed=new Set([...names,'external-history.json','tmdb-secret.json','omdb-secret.json']);
 // A backup cannot inject executables, arbitrary filenames or traversal paths.
 for(const [name,value] of Object.entries(data.files)){
  if(!allowed.has(name))continue;
  if(name==='settings.json'){
   if(!Array.isArray(value.folders)||value.folders.some(x=>!x||!path.isAbsolute(x.path)||!['filmes','series'].includes(x.category)))
    throw Error('Pastas inválidas no backup.');
  }
  if(!value||typeof value!=='object')throw Error('Preferência inválida no backup.');
 }
 for(const [name,value] of Object.entries(data.files))if(allowed.has(name)){
  if(name==='external-history.json'){
   if(!Array.isArray(value)||value.length>10000)throw Error('Histórico inválido');
   const dir=config.file('external-history');
   fs.mkdirSync(dir,{recursive:true});
   for(const item of value){
    if(!/^[a-f0-9]{64}\.json$/.test(item.name)||!item.value||typeof item.value.file!=='string')
     throw Error('Entrada de histórico inválida');
    atomicWriteSync(path.join(dir,item.name),JSON.stringify(item.value),{encoding:'utf8',mode:0o600});
   }
  }else atomicWriteSync(config.file(name),JSON.stringify(value,null,2),{encoding:'utf8',mode:0o600});
 }
 let restored=0,skipped=0;
 const roots=folders();
 for(const item of data.progress){
  if(typeof item.relative!=='string'||path.isAbsolute(item.relative)||typeof item.xml!=='string'||item.xml.length>65536||!item.xml.includes('<network_database>')){skipped++;continue}
  const root=roots.find(r=>r.path===item.root&&r.category===item.category)||roots.find(r=>r.category===item.category);
  if(!root){skipped++;continue}
  const absoluteRoot=path.resolve(root.path),destination=path.resolve(absoluteRoot,item.relative),relative=path.relative(absoluteRoot,destination);
  if(relative.startsWith('..')||path.isAbsolute(relative)||!/^\..+\.\d+\.archos\.resume\.xml$/.test(path.basename(destination))||!fs.existsSync(path.dirname(destination))){skipped++;continue}
  let cursor=path.dirname(destination),symlink=false;
  while(cursor!==absoluteRoot){
   try{if(fs.lstatSync(cursor).isSymbolicLink()){symlink=true;break}}
   catch{symlink=true;break}
   const parent=path.dirname(cursor);
   if(parent===cursor){symlink=true;break}
   cursor=parent;
  }
  if(symlink){skipped++;continue}
  const base=path.basename(destination).replace(/^\./,'').replace(/\.\d+\.archos\.resume\.xml$/,'');
  if(!fs.existsSync(path.join(path.dirname(destination),base))){skipped++;continue}
  // Keep the restored sidecar newer than existing variants, as Nova picks the newest.
  atomicWriteSync(destination,item.xml,'utf8');
  const now=new Date();
  fs.utimesSync(destination,now,now);
  restored++;
 }
 return {restored,skipped,safetyBackup:before};
}
async function dailyBackup(){
 if(!folders().length)return null;
 const destination=config.file(path.join('backups','automatico-'+new Date().toISOString().slice(0,10)+'.fua-backup.json'));
 if(!fs.existsSync(destination))return exportBackup(destination);
 return null;
}
module.exports={create,exportBackup,restoreBackup,loadBackup,dailyBackup};
if(require.main===module){
 (async()=>{
  const [action,file,secretFlag]=process.argv.slice(2);
  const value=action==='export'?await exportBackup(path.resolve(file),secretFlag==='--include-secrets')
   :action==='restore'?await restoreBackup(path.resolve(file))
   :action==='daily'?await dailyBackup():null;
  if(!value&&action!=='daily')throw Error('Use export, restore ou daily.');
  console.log(JSON.stringify(value));
 })().catch(e=>{console.error(e.message);process.exitCode=1});
}
