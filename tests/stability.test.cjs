// Regressões de estabilidade: varredura assíncrona com cache, gravações
// atômicas, tetos de cache em disco, handlers do servidor e polling.
const fs=require('fs'),path=require('path'),os=require('os'),net=require('net'),crypto=require('crypto');
const assert=require('node:assert/strict'),{spawn}=require('child_process'),{Writable}=require('stream');
const root=path.resolve(__dirname,'..');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'fua-stability-'));
const data=path.join(base,'data'),movies=path.join(base,'movies'),series=path.join(base,'series');
fs.mkdirSync(data,{recursive:true});fs.mkdirSync(movies,{recursive:true});
fs.mkdirSync(path.join(series,'Show'),{recursive:true});
process.env.FUA_DATA_DIR=data;
fs.writeFileSync(path.join(data,'settings.json'),JSON.stringify({folders:[
 {category:'filmes',path:movies},{category:'series',path:series}]}));
// Semeia cast-credits antes do require: 600 válidos + 5 expirados.
const seeded={};
for(let i=0;i<600;i++)seeded['movie/'+i]={cast:[{id:i+1,name:'A'+i,character:'',photo:null}],expires:Date.now()+86400000};
for(let i=0;i<5;i++)seeded['movie/expired'+i]={cast:[],expires:Date.now()-1000};
fs.writeFileSync(path.join(data,'cast-credits.json'),JSON.stringify(seeded));
// Biblioteca: um filme com progresso, um assistido, um episódio.
fs.writeFileSync(path.join(movies,'Alpha.2020.mkv'),'x');
fs.writeFileSync(path.join(movies,'.Alpha.2020.mkv.10.archos.resume.xml'),
 '<network_database><path>Alpha.2020.mkv</path><last_position>12345</last_position></network_database>');
fs.writeFileSync(path.join(movies,'Beta.2021.mkv'),'x');
fs.writeFileSync(path.join(movies,'.Beta.2021.mkv.100.archos.resume.xml'),
 '<network_database><path>Beta.2021.mkv</path><last_position>-2</last_position></network_database>');
fs.writeFileSync(path.join(series,'Show','Show.S01E01.mkv'),'x');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const noTmpLeftovers=dir=>assert.deepEqual(
 fs.readdirSync(dir).filter(n=>n.endsWith('.tmp')),[],'sem temporários sobrando em '+dir);

(async()=>{
 // --- Guardas de fonte: temp sempre único, sem polling fixo ---
 for(const name of fs.readdirSync(path.join(root,'app')).filter(n=>n.endsWith('.cjs'))){
  const text=fs.readFileSync(path.join(root,'app',name),'utf8');
  for(const line of text.split('\n'))
   if(line.includes('.tmp'))assert(line.includes('randomBytes'),name+': temp sem aleatório: '+line.trim());
 }
 const mediaSource=fs.readFileSync(path.join(root,'app/media.cjs'),'utf8');
 const librarySource=fs.readFileSync(path.join(root,'app/library.js'),'utf8');
 assert(!mediaSource.includes('setInterval'),'media.cjs sem setInterval');
 assert(!librarySource.includes('setInterval'),'library.js sem setInterval');
 assert(fs.readFileSync(path.join(root,'app/thumbnails.cjs'),'utf8').includes("stream.on('error'"));
 const serverSource=fs.readFileSync(path.join(root,'app/native-server.cjs'),'utf8');
 assert(serverSource.includes("server.on('clientError'")&&serverSource.includes('EADDRINUSE'));

 // --- Varredura assíncrona: coalescência, cache, invalidação ---
 const media=require('../app/media.cjs');
 const p1=media.index(),p2=media.index();
 assert.equal(p1,p2,'pedidos simultâneos dividem a mesma varredura');
 const videos=await p1;
 assert.equal(videos.length,3);
 const alpha=videos.find(v=>v.name==='Alpha.2020.mkv');
 assert.equal(alpha.position,12345);
 assert.equal(videos.find(v=>v.name==='Beta.2021.mkv').watched,true);
 assert.equal(videos.find(v=>v.name==='Show.S01E01.mkv').group,'Show');
 assert.equal(await media.resolveFile(alpha.id),path.join(movies,'Alpha.2020.mkv'));
 assert.equal(await media.resolveFile('0'.repeat(20)),null);
 fs.writeFileSync(path.join(movies,'Gamma.2022.mkv'),'x');
 assert.equal(await media.index(),videos,'dentro do TTL devolve o cache');
 media.writeResume(path.join(movies,'Alpha.2020.mkv'),20000,100000);
 const afterWrite=await media.index();
 assert.equal(afterWrite.length,4,'gravar progresso invalida o cache');
 assert.equal(afterWrite.find(v=>v.name==='Alpha.2020.mkv').position,20000);
 noTmpLeftovers(movies);
 assert(fs.readdirSync(path.join(data,'sync-backups')).length>=1,'backup do sidecar antigo');
 // TTL vencido + mtimes iguais: estende sem revarrer; pasta mudou: revarre.
 media._setIndexTtlMsForTest(40);
 await wait(60);
 assert.equal(await media.index(),afterWrite,'mtime igual estende o cache');
 fs.writeFileSync(path.join(movies,'Delta.2023.mkv'),'x');
 const future=new Date(Date.now()+5000);fs.utimesSync(movies,future,future);
 await wait(60);
 const afterChange=await media.index();
 assert.equal(afterChange.length,5,'mtime da pasta mudou: revarre');
 media._setIndexTtlMsForTest(5000);
 // groups() assíncrono sobre o mesmo índice
 const shelf=require('../app/library-meta.cjs');
 assert.equal((await shelf.groups()).length,5);

 // --- Backup: exportações simultâneas no mesmo destino ---
 const backup=require('../app/backup.cjs');
 const dest=path.join(base,'export.fua-backup.json');
 await Promise.all(Array.from({length:8},()=>backup.exportBackup(dest)));
 const parsed=JSON.parse(fs.readFileSync(dest,'utf8'));
 assert.equal(parsed.format,'fua-player-backup');
 assert(parsed.progress.length>=2);
 noTmpLeftovers(base);
 if(process.platform!=='win32')
  assert.equal(fs.statSync(dest).mode&0o777,0o600,'backup com mode 0600');
 const restored=await backup.restoreBackup(dest);
 assert(restored.restored>=2);
 noTmpLeftovers(data);noTmpLeftovers(movies);

 // --- Cast credits: expirados fora, teto respeitado ---
 const credits=require('../app/cast-credits.cjs');
 const tmdb=async()=>({cast:[{id:7,name:'Novo',character:'Lead',profile_path:null}]});
 assert.equal((await credits.get(tmdb,'movie',9999)).cast[0].name,'Novo');
 const onDisk=JSON.parse(fs.readFileSync(path.join(data,'cast-credits.json'),'utf8'));
 assert(Object.keys(onDisk).length<=credits.limits.maxEntries,'teto de entradas');
 assert(!Object.keys(onDisk).some(k=>k.includes('expired')),'expirados removidos');
 assert(onDisk['movie/9999/credits'],'entrada nova guardada');
 assert(!onDisk['movie/0'],'mais antigo saiu pelo teto');
 noTmpLeftovers(data);

 // --- Cast photo: teto por quantidade e por bytes, recém-usado fica ---
 const photos=require('../app/cast-photo-cache.cjs');
 const photoDir=path.join(data,'cast-photo-source-cache');
 fs.mkdirSync(photoDir,{recursive:true});
 const url='https://image.tmdb.org/t/p/w185/keep.jpg';
 const keepName='1-'+crypto.createHash('sha256').update(url).digest('hex').slice(0,16)+'.image';
 const jpeg=Buffer.from([255,216,255,224,0,0,0,0,0]);
 const old=new Date(Date.now()-3600000);
 fs.writeFileSync(path.join(photoDir,keepName),jpeg);fs.utimesSync(path.join(photoDir,keepName),old,old);
 for(let i=2;i<=8;i++){
  const f=path.join(photoDir,i+'-'+'a'.repeat(16)+'.image');
  fs.writeFileSync(f,jpeg);fs.utimesSync(f,old,old);
 }
 Object.assign(photos.limits,{maxFiles:5,maxBytes:64*1024*1024,graceMs:0});
 const person={id:1,photo:url};
 await photos.load([person]);
 assert.equal(person.image,path.join(photoDir,keepName));
 assert(fs.existsSync(person.image),'recém-usado não é apagado pelo teto');
 assert.equal(fs.readdirSync(photoDir).filter(n=>n.endsWith('.image')).length,5,'teto de arquivos');
 for(const n of fs.readdirSync(photoDir))fs.unlinkSync(path.join(photoDir,n));
 for(let i=1;i<=4;i++){
  const f=path.join(photoDir,i+'-'+'b'.repeat(16)+'.image');
  fs.writeFileSync(f,Buffer.alloc(400,1));fs.utimesSync(f,new Date(Date.now()-i*1000),new Date(Date.now()-i*1000));
 }
 Object.assign(photos.limits,{maxFiles:100,maxBytes:1000});
 await photos.load([]);
 const remaining=fs.readdirSync(photoDir).filter(n=>n.endsWith('.image'));
 assert(remaining.reduce((sum,n)=>sum+fs.statSync(path.join(photoDir,n)).size,0)<=1000,'teto de bytes');
 Object.assign(photos.limits,{maxFiles:600,maxBytes:64*1024*1024,graceMs:120000});

 // --- Episode images: valida tamanho/magic, teto com keep ---
 const episodeList=require('../app/episode-list.cjs');
 const episodeDir=path.join(data,'episode-photo-cache');
 const id=n=>String(n).padStart(20,'0').replace(/./g,c=>'abcdef'[Number(c)%6]);
 const reply=(bytes,headers)=>({ok:true,headers:{get:k=>headers?.[k]??null},arrayBuffer:async()=>bytes});
 const big=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(3*1024*1024)]);
 const cases={episodes:[
  {id:id(1),photo:'https://image.tmdb.org/big.jpg'},
  {id:id(2),photo:'https://image.tmdb.org/fake.jpg'},
  {id:id(3),photo:'https://image.tmdb.org/declared.jpg'},
  {id:id(4),photo:'https://image.tmdb.org/ok.jpg'},
 ]};
 const request=async url=>{
  if(url.href.endsWith('big.jpg'))return reply(big);
  if(url.href.endsWith('fake.jpg'))return reply(Buffer.from('not an image at all'));
  if(url.href.endsWith('declared.jpg'))return reply(jpeg,{'content-length':String(9*1024*1024)});
  return reply(jpeg);
 };
 await episodeList.thumbnailImages(cases,request);
 assert.equal(cases.episodes[0].imageFile,undefined,'imagem grande demais rejeitada');
 assert.equal(cases.episodes[1].imageFile,undefined,'magic inválido rejeitado');
 assert.equal(cases.episodes[2].imageFile,undefined,'content-length grande rejeitado');
 assert(fs.existsSync(cases.episodes[3].imageFile),'imagem válida guardada');
 noTmpLeftovers(episodeDir);
 for(let i=10;i<16;i++){
  const f=path.join(episodeDir,id(i)+'-source.jpg');
  fs.writeFileSync(f,jpeg);fs.utimesSync(f,old,old);
 }
 Object.assign(episodeList.limits,{maxFiles:3,graceMs:0});
 await episodeList.thumbnailImages({episodes:[cases.episodes[3]]},request);
 assert(fs.existsSync(cases.episodes[3].imageFile),'recém-usado fica');
 assert.equal(fs.readdirSync(episodeDir).filter(n=>n.endsWith('-source.jpg')).length,3,'teto de arquivos');
 Object.assign(episodeList.limits,{maxFiles:800,graceMs:120000});

 // --- Thumbnails: erro de stream vira 404, arquivo bom é servido ---
 const thumbnails=require('../app/thumbnails.cjs');
 function mockRes(){
  const chunks=[];
  const res=new Writable({write(chunk,enc,cb){chunks.push(chunk);cb()}});
  res.headersSent=false;res.status=null;res.chunks=chunks;
  res.writeHead=code=>{res.status=code;res.headersSent=true};
  return res;
 }
 let res=mockRes();
 thumbnails.sendPng(res,path.join(base,'nao-existe.png'));
 await wait(50);
 assert.equal(res.status,404,'arquivo sumido vira 404 sem derrubar');
 const pngPath=path.join(base,'thumb.png');fs.writeFileSync(pngPath,Buffer.from([137,80,78,71,1,2,3]));
 res=mockRes();
 thumbnails.sendPng(res,pngPath);
 await new Promise(r=>res.on('finish',r));
 assert.equal(res.status,200);
 assert.deepEqual(Buffer.concat(res.chunks),fs.readFileSync(pngPath));

 // --- Servidor: EADDRINUSE sai limpo, clientError não derruba ---
 const port=18780+Math.floor(Math.random()*500);
 const env={...process.env,FUA_DATA_DIR:path.join(base,'server-data'),FUA_PORT:String(port)};
 const first=spawn(process.execPath,[path.join(root,'app/native-server.cjs')],{env,stdio:['ignore','pipe','pipe']});
 let firstLog='';first.stdout.on('data',c=>firstLog+=c);first.stderr.on('data',c=>firstLog+=c);
 try{
  for(let i=0;i<100&&!firstLog.includes('Minha Biblioteca');i++)await wait(50);
  assert(firstLog.includes('Minha Biblioteca'),'servidor subiu: '+firstLog);
  const shelfReply=await fetch('http://127.0.0.1:'+port+'/api/shelf/library');
  assert.equal(shelfReply.status,200);
  assert(Array.isArray((await shelfReply.json()).titles));
  const second=spawn(process.execPath,[path.join(root,'app/native-server.cjs')],{env,stdio:['ignore','pipe','pipe']});
  let secondLog='';second.stdout.on('data',c=>secondLog+=c);second.stderr.on('data',c=>secondLog+=c);
  const secondExit=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('segunda instância não saiu')),10000);
   second.on('exit',code=>{clearTimeout(timer);resolve(code)});
  });
  assert.equal(secondExit,1,'segunda instância sai com código 1');
  assert(secondLog.includes('já está em uso'),'mensagem clara de porta ocupada: '+secondLog);
  assert.equal((await fetch('http://127.0.0.1:'+port+'/api/shelf/library')).status,200,
   'primeira instância continua viva');
  await new Promise(resolve=>{
   const socket=net.connect(port,'127.0.0.1',()=>socket.write('lixo total\r\n\r\n'));
   socket.on('data',()=>{});
   socket.on('close',resolve);socket.on('error',resolve);
   setTimeout(()=>{socket.destroy();resolve()},3000);
  });
  assert.equal((await fetch('http://127.0.0.1:'+port+'/api/shelf/library')).status,200,
   'servidor sobrevive a pedido malformado');
 }finally{first.kill()}

 console.log('PASS: async index cache/coalescing/mtime, atomic writes, cache caps, image validation, stream/server error handlers, no fixed polling');
})().catch(e=>{console.error(e);process.exitCode=1})
 .finally(()=>fs.rmSync(base,{recursive:true,force:true}));
