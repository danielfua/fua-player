const fs=require('fs'),path=require('path'),crypto=require('crypto'),media=require('./media.cjs');
const config=require('./app-config.cjs');const file=config.file('library-metadata.json');let cache={},cacheStamp='';try{cache=JSON.parse(fs.readFileSync(file,'utf8'));const st=fs.statSync(file);cacheStamp=st.mtimeMs+':'+st.size}catch{}let job={running:false,done:0,total:0,error:null};
// Só relê o JSON de metadados quando ele muda no disco (mtime+tamanho).
function reloadCache(){try{const st=fs.statSync(file),stamp=st.mtimeMs+':'+st.size;if(stamp===cacheStamp)return;cache=JSON.parse(fs.readFileSync(file,'utf8'));cacheStamp=stamp}catch{}}
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function parse(v){let name=v.name.replace(/\.[^.]+$/,'').replace(/^\[[^\]]+\]\s*/,'');const m=name.match(/S(\d{1,2})E(\d{1,3})/i);let type=v.category==='series'||m?'tv':'movie';let prefix=m?name.slice(0,m.index):name;
 const year=prefix.match(/(?:^|[. (])((?:19|20)\d{2})(?=[. )]|$)/);let title=prefix.slice(0,year?year.index:undefined);if(!m&&!year){const ep=name.match(/\s-\s(\d{1,3})(?:\s|$)/);if(type==='tv'&&ep)title=name.slice(0,ep.index);else if(type==='movie')type='video'}
 title=title.replace(/[._]+/g,' ').replace(/\s+/g,' ').replace(/[\s-]+$/,'').trim();
 if(type==='tv'&&/^A Marvel Television Special Presentation /i.test(title))title=title.replace(/^A Marvel Television Special Presentation /i,'');
 if(type==='movie')title=title.replace(/^A Marvel Television Special Presentation /i,'');
 const key=crypto.createHash('sha256').update(type+':'+fold(title)).digest('hex').slice(0,16);const fallback=name.match(/\s-\s(\d{1,3})(?:\s|$)/);
 return {key,type,title,year:year?year[1]:null,season:m?Number(m[1]):type==='tv'?1:null,episode:m?Number(m[2]):type==='tv'&&fallback?Number(fallback[1]):null};}
async function groups(){reloadCache();const map=new Map();for(const v of await media.index()){const p=parse(v);if(!map.has(p.key))map.set(p.key,{key:p.key,type:p.type,title:p.title,year:p.year,items:[]});map.get(p.key).items.push({...v,season:p.season,episode:p.episode});}return [...map.values()].map(g=>{g.items.sort((a,b)=>(a.season||0)-(b.season||0)||(a.episode||0)-(b.episode||0)||a.name.localeCompare(b.name));const m=cache[g.key]?.metadata;const recent=[...g.items].filter(x=>x.position>0&&!x.watched).sort((a,b)=>b.updated-a.updated)[0];return {...g,...m,key:g.key,type:g.type,localTitle:g.title,items:g.items,resume:recent||null,watched:g.items.filter(x=>x.watched).length,updated:Math.max(...g.items.map(x=>x.updated)),identified:!!m?.tmdb,genres:m?.genres||[]}}).sort((a,b)=>b.updated-a.updated||a.title.localeCompare(b.title));}
function key(){return JSON.parse(fs.readFileSync(config.file('tmdb-secret.json'),'utf8')).key}
async function tmdb(route,params={}){const u=new URL('https://api.themoviedb.org/3/'+route);for(const[k,v]of Object.entries({api_key:key(),language:'pt-BR',include_adult:'false',...params}))u.searchParams.set(k,v);const r=await fetch(u,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('TMDB temporariamente indisponível');return r.json()}
function pickLogo(logos){const priority={pt:0,en:1};const list=logos.filter(x=>x.file_path&&x.width>=200).sort((a,b)=>(priority[a.iso_639_1]??2)-(priority[b.iso_639_1]??2)||(b.vote_average||0)-(a.vote_average||0)||(b.width||0)-(a.width||0));return list[0]?'https://image.tmdb.org/t/p/original'+list[0].file_path:null}
function metadata(d,type){return {tmdb:d.id,title:d.title||d.name,year:(d.release_date||d.first_air_date||'').slice(0,4),synopsis:d.overview||'',logo:pickLogo(d.images?.logos||[]),poster:d.poster_path?'https://image.tmdb.org/t/p/w780'+d.poster_path:null,backdrop:d.backdrop_path?'https://image.tmdb.org/t/p/original'+d.backdrop_path:null,rating:d.vote_average||0,genres:(d.genres||[]).map(g=>g.name),runtime:d.runtime||null}}
let trendingCache;
const trailerCache = new Map();
async function trailer(type,id) {
 const cacheKey=type+'/'+id;
 const cached=trailerCache.get(cacheKey);
 if(cached?.expires>Date.now())return cached.value;
 const data=await tmdb(cacheKey+'/videos',{include_video_language:'pt,en,null'});
 const videos=(data.results||[]).filter(v=>v.site==='YouTube'&&v.type==='Trailer'&&/^[\w-]{11}$/.test(v.key));
 const rank=v=>(v.iso_639_1==='pt'?0:v.iso_639_1==='en'?10:20)+(v.official?0:3)+(v.iso_3166_1==='BR'?0:1);
 videos.sort((a,b)=>rank(a)-rank(b));
 const video=videos[0];
 const value=video?{key:video.key,name:video.name,language:video.iso_639_1,official:!!video.official}:null;
 if(trailerCache.size>=100)trailerCache.delete(trailerCache.keys().next().value);
 trailerCache.set(cacheKey,{value,expires:Date.now()+30*60*1000});
 return value;
}
let trendingRequest;
async function trending() {
 const credential = key();
 if (!credential) throw Error('Configure sua chave do TMDB para ver os títulos em alta.');
 if (trendingCache?.credential === credential && trendingCache.expires > Date.now())
  return trendingCache.titles;
 if (trendingRequest?.credential === credential) return trendingRequest.promise;

 const promise = (async () => {
  const data = await tmdb('trending/all/week');
  const candidates = data.results.filter(item => !item.adult &&
   ['movie','tv'].includes(item.media_type)).slice(0,12);
  const enrich = require('./library-enrich.cjs');
  const hasOmdb = fs.existsSync(config.file('omdb-secret.json'));
  const titles = [];
  for (let i = 0; i < candidates.length; i += 4) {
   const batch = await Promise.all(candidates.slice(i,i+4).map(async item => {
    const type = item.media_type;
    const detail = await tmdb(type+'/'+item.id,{
     append_to_response:type==='tv'?'images,external_ids,aggregate_credits':'images,external_ids,credits',include_image_language:'pt,en,null'
    }).catch(() => ({}));
    const result = metadata({...item,...detail,overview:detail.overview||item.overview},type);
    const ratings = hasOmdb ? await enrich.omdb(detail.imdb_id || detail.external_ids?.imdb_id) : null;
    const cast=require('./cast-credits.cjs').normalize((type==='tv'?detail.aggregate_credits:detail.credits)?.cast||[]);
    return {...result,type,key:type+'-'+item.id,items:[],ratings,cast};
   }));
   titles.push(...batch);
  }
  trendingCache = {credential,titles,expires:Date.now()+30*60*1000};
  return titles;
 })();
 trendingRequest = {credential,promise};
 try { return await promise; }
 finally { if (trendingRequest?.promise === promise) trendingRequest = null; }
}
function score(d,g){const a=fold(g.title).split(' ').filter(s=>s.length>1),b=fold((d.title||d.name||'')+' '+(d.original_title||d.original_name||'')),matched=a.filter(w=>b.includes(w)).length;return matched/Math.max(a.length,1)+(g.year&&(d.release_date||d.first_air_date||'').startsWith(g.year)?.5:0)}
// Escrita atômica com temp único: leitores nunca veem JSON truncado e
// os workers do scan não colidem no mesmo temporário.
function save(){const temp=file+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';try{fs.writeFileSync(temp,JSON.stringify(cache));fs.renameSync(temp,file);const st=fs.statSync(file);cacheStamp=st.mtimeMs+':'+st.size}catch(e){try{fs.unlinkSync(temp)}catch{}throw e}}
async function scan(force=false){if(job.running)return;const candidates=(await groups()).filter(g=>g.type!=='video'&&(force&&!cache[g.key]?.manual||!cache[g.key]));job={running:true,done:0,total:candidates.length,error:null};let cursor=0;async function worker(){while(cursor<candidates.length){const g=candidates[cursor++];try{const data=await tmdb('search/'+g.type,{query:g.title});const results=(data.results||[]).sort((a,b)=>score(b,g)-score(a,g));const best=results[0];if(best&&score(best,g)>=.65){const d=await tmdb(g.type+'/'+best.id,{append_to_response:'images',include_image_language:'pt,en,null'});cache[g.key]={metadata:metadata(d,g.type),checked:Date.now()}}else cache[g.key]={metadata:null,checked:Date.now()};save()}catch{job.error='Alguns títulos ficaram sem identificação. Você pode tentar novamente.'}job.done++}}try{await Promise.all([worker(),worker(),worker()])}finally{try{await exports.enrich(force)}catch{}job.running=false}}
exports.enrich=async(force=false)=>require('./library-enrich.cjs').refreshMetadata(await groups(),tmdb,force);
exports.parse=parse;exports.groups=groups;exports.tmdb=tmdb;
exports.api=async(req,res,url)=>{if(!url.pathname.startsWith('/api/shelf/'))return false;const reply=(code,d)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(d))};if(req.headers.host!==(process.env.FUA_ENGINE==='native'?'127.0.0.1:'+(process.env.FUA_PORT||'8768'):'127.0.0.1:8767')){reply(403,{error:'Origem não autorizada'});return true}try{
 if(url.pathname==='/api/shelf/library'&&req.method==='GET'){reply(200,{titles:await groups(),job});return true}
 const trailerRoute=url.pathname.match(/^\/api\/shelf\/trailer\/(movie|tv)\/(\d{1,12})$/);
 if(trailerRoute&&req.method==='GET'){reply(200,{trailer:await trailer(trailerRoute[1],trailerRoute[2])});return true;}
 const ratingRoute=url.pathname.match(/^\/api\/shelf\/ratings\/(movie|tv)\/(\d{1,12})$/);
 if(ratingRoute&&req.method==='GET'){
  const [,type,id]=ratingRoute;
  const enrich=require('./library-enrich.cjs');
  const local=(await groups()).find(g=>g.type===type&&String(g.tmdb)===id);
  const stored=local&&enrich.title(local.key)?.ratings;
  if(stored?.imdb&&stored?.rotten){reply(200,stored);return true;}
  if(!fs.existsSync(config.file('omdb-secret.json'))){reply(200,stored||{});return true;}
  const ids=await tmdb(type+'/'+id+'/external_ids');
  reply(200,{...stored,...await enrich.omdb(ids.imdb_id)});
  return true;
 }
 if(url.pathname==='/api/shelf/trending'&&req.method==='GET'){
  try { key(); } catch { reply(400,{error:'Configure sua chave do TMDB para ver os títulos em alta.'});return true; }
  reply(200,{titles:await trending()});return true;
 }
 if(url.pathname==='/api/shelf/scan'&&req.method==='POST'){if(!['http://127.0.0.1:8767','http://127.0.0.1:8768','http://127.0.0.1:8769','http://127.0.0.1:8780','http://127.0.0.1:'+(process.env.FUA_PORT||'8780')].includes(req.headers.origin)){reply(403,{error:'Origem não autorizada'});return true}scan(url.searchParams.get('retry')==='1').catch(()=>{});reply(202,{started:true});return true}
 const match=url.pathname.match(/^\/api\/shelf\/([a-f0-9]{16})\/season\/(\d{1,2})$/);if(match&&req.method==='GET'){const g=(await groups()).find(g=>g.key===match[1]);if(!g||g.type!=='tv'||!g.tmdb){reply(200,{episodes:[]});return true}const d=await tmdb('tv/'+g.tmdb+'/season/'+Number(match[2]));const castInfo=await require('./cast-credits.cjs').get(tmdb,'tv',g.tmdb,Number(match[2]));reply(200,{...castInfo,episodes:(d.episodes||[]).map(e=>({episode:e.episode_number,title:e.name,synopsis:e.overview,runtime:e.runtime,still:e.still_path?'https://image.tmdb.org/t/p/w780'+e.still_path:null}))});return true}
 const detail=url.pathname.match(/^\/api\/shelf\/([a-f0-9]{16})\/extra$/);if(detail&&req.method==='GET'){const stored=require('./library-enrich.cjs').title(detail[1])||{};const g=(await groups()).find(g=>g.key===detail[1]);const credits=g?.tmdb?await require('./cast-credits.cjs').get(tmdb,g.type,g.tmdb):{};reply(200,{...stored,...credits,updated:stored.updated||Date.now()});return true}
 const tech=url.pathname.match(/^\/api\/shelf\/file\/([a-f0-9]{20})$/);if(tech&&req.method==='GET'){reply(200,await require('./library-enrich.cjs').technical(tech[1],media));return true}
 reply(404,{error:'Não encontrado'});
 }catch{reply(500,{error:'Não foi possível carregar a biblioteca agora.'})}return true};






exports.upgradeArtwork=async()=>{let done=0,logos=0,failed=0;const list=(await groups()).filter(g=>g.tmdb);for(const g of list){try{const d=await tmdb(g.type+'/'+g.tmdb,{append_to_response:'images',include_image_language:'pt,en,null'});const art=metadata(d,g.type);cache[g.key].metadata={...cache[g.key].metadata,poster:art.poster,backdrop:art.backdrop,logo:art.logo};cache[g.key].artworkChecked=Date.now();save();done++;if(art.logo)logos++}catch{failed++}}return {titles:done,logos,failed}};
