const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process'),config=require('./app-config.cjs');
let queue=Promise.resolve();const jobs=new Map();
function trim(dir,keep){
 let maximum=10;
 try{maximum=Math.max(1,Math.min(100,Number(JSON.parse(fs.readFileSync(config.file('preview-settings.json'),'utf8')).maxMedia)||10))}catch{}
 let files;
 try{
  files=fs.readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.png$/.test(n)).map(n=>{
   const file=path.join(dir,n);
   let mtimeMs=0;try{mtimeMs=fs.statSync(file).mtimeMs}catch{}
   return {file,mtimeMs};
  }).sort((a,b)=>b.mtimeMs-a.mtimeMs);
 }catch{return}
 const retained=new Set([keep,...files.filter(f=>f.file!==keep).slice(0,maximum-1).map(f=>f.file)]);
 for(const {file} of files)if(!retained.has(file)){
  // Limpeza é best-effort: arquivo que sumiu no meio não derruba a miniatura.
  try{fs.unlinkSync(file)}catch{}
  try{fs.unlinkSync(file+'.bgra')}catch{}
 }
}
exports.frame=file=>{
 const stat=fs.statSync(file);
 const key=crypto.createHash('sha256').update('windows-v1:'+file+':'+stat.size+':'+stat.mtimeMs).digest('hex');
 const dir=config.file('thumbnails'),out=path.join(dir,key+'.png');
 if(fs.existsSync(out)){
  try{const now=new Date();fs.utimesSync(out,now,now)}catch{}
  trim(dir,out);
  return Promise.resolve(out);
 }
 if(jobs.has(key))return jobs.get(key);
 const job=queue.catch(()=>{}).then(()=>new Promise((resolve,reject)=>{
  fs.mkdirSync(dir,{recursive:true});
  const child=spawn(path.join(__dirname,'fua-native/FuaThumbnail.exe'),[file,'5',out],{windowsHide:true,stdio:'ignore'});
  const timeout=setTimeout(()=>child.kill(),22000);
  child.on('error',e=>{clearTimeout(timeout);reject(e)});
  child.on('close',code=>{
   clearTimeout(timeout);
   if(code===0&&fs.existsSync(out)){
    try{fs.unlinkSync(out+'.bgra')}catch{}
    trim(dir,out);
    resolve(out);
   }else reject(Error('Miniatura indisponível'));
  });
 })).finally(()=>jobs.delete(key));
 jobs.set(key,job);
 queue=job;
 return job;
};
// Envia o PNG com tratamento de erro: se o arquivo sumir ou o cliente
// desconectar no meio, encerra limpo em vez de derrubar o processo.
function sendPng(res,png){
 const stream=fs.createReadStream(png);
 stream.on('error',e=>{
  console.error('Miniatura ilegível:',e.message);
  if(!res.headersSent&&!res.writableEnded){res.writeHead(404);res.end()}
  else res.destroy();
 });
 res.on('close',()=>stream.destroy());
 stream.once('open',()=>{
  if(res.writableEnded){stream.destroy();return}
  res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, max-age=86400'});
  stream.pipe(res);
 });
}
exports.sendPng=sendPng;
exports.api=async(req,res,url)=>{
 const match=url.pathname.match(/^\/api\/thumbnail\/([a-f0-9]{20})$/);
 if(!match||req.method!=='GET')return false;
 try{
  const file=await require('./media.cjs').resolveFile(match[1]);
  if(!file){res.writeHead(404);res.end();return true}
  sendPng(res,await exports.frame(file));
 }catch{
  if(!res.headersSent&&!res.writableEnded){res.writeHead(404);res.end()}
  else res.destroy();
 }
 return true;
};
