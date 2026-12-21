const fs=require('fs'),path=require('path'),crypto=require('crypto'),config=require('./app-config.cjs');
const dir=config.file('cast-photo-source-cache');
// Teto do cache em disco: sem isso ele crescia para sempre a cada título novo.
const limits={maxFiles:600,maxBytes:64*1024*1024,graceMs:120000};
// Apaga os arquivos mais antigos (por mtime, atualizado a cada uso) até
// voltar ao teto. Nunca apaga os recém-usados desta chamada nem arquivos
// muito recentes, que outro processo pode estar usando agora.
function trimCache(keep=new Set()){
 let names;
 try{names=fs.readdirSync(dir)}catch{return}
 const now=Date.now(),files=[];
 for(const name of names){
  if(!/^\d+-[a-f0-9]{16}\.image$/.test(name))continue;
  const file=path.join(dir,name);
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
async function load(people){
 fs.mkdirSync(dir,{recursive:true});
 let index=0;
 const used=new Set();
 async function worker(){
  while(index<people.length){
   const person=people[index++];
   try{
    if(!Number.isSafeInteger(person.id)||!person.photo)continue;
    const u=new URL(person.photo);
    if(u.protocol!=='https:'||u.hostname!=='image.tmdb.org')continue;
    const hash=crypto.createHash('sha256').update(u.href).digest('hex').slice(0,16);
    const file=path.join(dir,person.id+'-'+hash+'.image');
    if(fs.existsSync(file)){
     try{const now=new Date();fs.utimesSync(file,now,now)}catch{} // marca uso p/ LRU
    }else{
     const r=await fetch(u,{signal:AbortSignal.timeout(10000),redirect:'error'});
     if(!r.ok)throw Error('Image HTTP '+r.status);
     const bytes=Buffer.from(await r.arrayBuffer());
     if(bytes.length>2*1024*1024||bytes.length<8||!(bytes[0]===255&&bytes[1]===216||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))))
      throw Error('Invalid image');
     const temp=file+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
     try{fs.writeFileSync(temp,bytes);fs.renameSync(temp,file)}
     catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
    }
    person.image=file;
    used.add(file);
   }catch{}
  }
 }
 await Promise.all(Array.from({length:Math.min(4,people.length)},worker));
 trimCache(used);
 return people;
}
module.exports={load,trimCache,limits};
