require('./app-config.cjs');
process.env.FUA_ENGINE='native';
process.env.FUA_PORT=process.env.FUA_PORT||'8780';
const port=Number(process.env.FUA_PORT)||8780;
const origin='http://127.0.0.1:'+port;
const http=require('http'),fs=require('fs'),path=require('path'),media=require('./media.cjs'),shelf=require('./library-meta.cjs');
const allowed=new Map([['/','library.html'],['/library.html','library.html'],['/library.css','library.css'],['/library.js','library.js'],['/images/nova-banner.webp','images/nova-banner.webp'],['/images/free-my-tv.png','images/free-my-tv.png'],['/free-my-tv-rounded.ico','free-my-tv-rounded.ico']]);
for(const name of (fs.existsSync(path.join(__dirname,'images','flags'))?fs.readdirSync(path.join(__dirname,'images','flags')):[])){
 if(/^[a-z]{2}\.svg$/.test(name))allowed.set('/images/flags/'+name,'images/flags/'+name);
}
const types={'.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
 // Cliente que desconecta no meio não pode derrubar o servidor.
 res.on('error',e=>console.error('Erro na resposta:',e.message));
 req.on('error',e=>console.error('Erro no pedido:',e.message));
 try{
  const u=new URL(req.url,origin);
  if(req.headers.host!=='127.0.0.1:'+port){res.writeHead(403);res.end();return}
  if(u.pathname==='/api/native/window'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end();return}
   try{
    await require('./fua-native/bridge.cjs').show();
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({ready:true}));
   }catch(e){res.writeHead(500);res.end(JSON.stringify({error:e.message}))}
   return;
  }
  if(u.pathname==='/api/native/open'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end();return}
   try{
    let body='';
    for await(const chunk of req){body+=chunk;if(body.length>8192)throw Error('Pedido muito grande')}
    const file=JSON.parse(body).file;
    if(typeof file!=='string'||!fs.existsSync(file))throw Error('O vídeo não foi encontrado.');
    await require('./fua-native/bridge.cjs').open(path.resolve(file),0);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({ready:true}));
   }catch(e){res.writeHead(500);res.end(JSON.stringify({error:e.message}))}
   return;
  }
  if(u.pathname==='/api/maintenance/shutdown'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end();return}
   await media.flush();
   require('./fua-native/bridge.cjs').command({action:'quit'});
   res.setHeader('Content-Type','application/json');
   res.end('{"ok":true}');
   server.close(()=>process.exit(0));
   setTimeout(()=>process.exit(0),2000).unref();
   return;
  }
  if(u.pathname==='/api/maintenance/flush'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end();return}
   await media.flush();
   res.setHeader('Content-Type','application/json');
   res.end('{"ok":true}');
   return;
  }
  if(u.pathname==='/api/maintenance/reload'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403);res.end();return}
   media.resetSession();
   res.setHeader('Content-Type','application/json');
   res.end('{"ok":true}');
   return;
  }
  if(await require('./thumbnails.cjs').api(req,res,u))return;
  if(await shelf.api(req,res,u))return;
  if(await media.api(req,res,u))return;
  const name=allowed.get(u.pathname);
  if(!name){res.writeHead(404);res.end();return}
  fs.readFile(path.join(__dirname,name),(e,data)=>{
   if(res.writableEnded)return;
   if(e){res.writeHead(404);res.end();return}
   res.setHeader('Content-Type',types[path.extname(name)]);
   res.setHeader('Cache-Control','no-cache');
   res.end(data);
  });
 }catch(e){
  console.error('Erro ao atender pedido:',e.message);
  if(!res.headersSent&&!res.writableEnded){res.writeHead(500);res.end('Erro ao abrir a biblioteca')}
  else res.destroy();
 }
});
// Pedido malformado/conexão quebrada: responde 400 e segue vivo.
server.on('clientError',(err,socket)=>{
 console.error('Erro de cliente:',err.message);
 try{
  if(socket.writable&&!socket.destroyed)
   socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  else socket.destroy();
 }catch{socket.destroy()}
});
let listening=false;
server.on('error',err=>{
 if(!listening&&err.code==='EADDRINUSE'){
  // Outra instância já está no ar: avisa e sai sem tocar nela.
  console.error('A porta '+port+' já está em uso: o Fua Player provavelmente já está aberto. Esta instância vai encerrar.');
  process.exit(1);
 }
 console.error('Erro no servidor da biblioteca:',err.message);
 if(!listening)process.exit(1);
});
server.listen(port,'127.0.0.1',()=>{
 listening=true;
 console.log('Minha Biblioteca: '+origin+'/');
});
