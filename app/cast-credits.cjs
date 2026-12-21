const fs=require('fs'),crypto=require('crypto');
const config=require('./app-config.cjs');
const file=config.file('cast-credits.json'),pending=new Map();
// Teto de rotas guardadas: expirados saem sempre, e o excesso sai do mais
// antigo (a ordem do objeto é a de uso, renovada a cada acerto).
const limits={maxEntries:500};
let cache={};try{cache=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
function prune(entries){
 const now=Date.now();
 for(const route of Object.keys(entries))
  if(!(entries[route]?.expires>now))delete entries[route];
 const routes=Object.keys(entries);
 for(let i=0;i<routes.length-limits.maxEntries;i++)delete entries[routes[i]];
 return entries;
}
prune(cache);
function normalize(people){
 const byId=new Map();
 for(const p of people||[]){
  if(!Number.isSafeInteger(p.id)||p.id<=0)continue;
  const roles=(p.roles||[{character:p.character}]).map(r=>r.character).filter(Boolean);
  const old=byId.get(p.id);
  if(old){
   old.character=[...new Set([...old.character.split(' / ').filter(Boolean),...roles])].join(' / ');
   continue;
  }
  byId.set(p.id,{id:p.id,name:p.name||'',character:[...new Set(roles)].join(' / '),photo:p.profile_path?'https://image.tmdb.org/t/p/w185'+p.profile_path:null});
 }
 return [...byId.values()];
}
// Gravações serializadas com temp único: pedidos simultâneos não colidem
// no temporário nem ressuscitam entradas expiradas do disco.
let persistChain=Promise.resolve();
function persist(){
 persistChain=persistChain.then(()=>{
  let disk={};
  try{disk=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
  const merged=prune({...disk,...cache});
  cache=merged;
  const temp=file+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
  try{fs.writeFileSync(temp,JSON.stringify(merged));fs.renameSync(temp,file)}
  catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
 }).catch(()=>{});
 return persistChain;
}
async function read(tmdb,route){
 const hit=cache[route];
 if(hit?.expires>Date.now()){
  delete cache[route];cache[route]=hit; // renova a posição de uso (LRU)
  return hit.cast;
 }
 if(pending.has(route))return pending.get(route);
 const job=(async()=>{
  const d=await tmdb(route);
  const cast=normalize([...(d.cast||[]),...(d.guest_stars||[])]);
  delete cache[route];
  cache[route]={cast,expires:Date.now()+(cast.length?7*86400000:3600000)};
  prune(cache);
  await persist();
  return cast;
 })();
 pending.set(route,job);
 try{return await job}finally{pending.delete(route)}
}
async function get(tmdb,type,id,season=null,episode=null){
 if(!['tv','movie'].includes(type)||!Number.isSafeInteger(Number(id))||Number(id)<=0)return {cast:[],scope:'none'};
 const root=type+'/'+Number(id),levels=[];
 if(type==='tv'&&Number.isInteger(season)&&season>=0){
  if(Number.isInteger(episode)&&episode>0)levels.push(['episode',root+'/season/'+season+'/episode/'+episode+'/credits']);
  levels.push(['season',root+'/season/'+season+'/aggregate_credits']);
 }
 levels.push([type==='tv'?'series':'movie',root+(type==='tv'?'/aggregate_credits':'/credits')]);
 for(const [scope,route]of levels){
  try{
   const cast=await read(tmdb,route);
   if(cast.length)return {cast,scope,fallback:scope!==levels[0][0]};
  }catch{}
 }
 return {cast:[],scope:'none',fallback:false};
}
module.exports={get,normalize,limits};
