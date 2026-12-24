/* 離線功能：沒網路時用手機裡存好的那一份。照片等檔案由網頁（offline.js）存進來，這裡只負責拿出來用。
   只處理自己這一頁（scope 那個網址）和它用到的檔案，不影響同網站的其他版本。 */
const HOME=self.registration.scope,PATH=new URL(HOME).pathname,CACHE='trip:'+PATH;
const FONT=/^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const mine=u=>{const x=new URL(u);return x.origin===location.origin&&(x.pathname===PATH||x.pathname===PATH+'index.html')};
const page=t=>new Response(t,{headers:{'Content-Type':'text/html; charset=utf-8'}});
const late=(ms,v)=>new Promise(ok=>setTimeout(ok,ms,v));

self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(fresh().catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

/* 抓最新的網頁並存起來；內容不對（例如飯店 Wi-Fi 的登入頁）就不存 */
async function fresh(){
  const r=await fetch(HOME,{cache:'no-cache'});
  if(!r.ok||r.redirected)throw new Error('bad page');
  const t=await r.text();
  if(!t.includes('name="trip-v"'))throw new Error('not our page');
  await (await caches.open(CACHE)).put(HOME,page(t));
  return t;
}
/* 開網頁：先問網路要最新版，5 秒內拿不到就先用存好的，新版繼續在背景下載 */
async function open(net){
  const got=net.then(page,()=>null);
  const old=await (await caches.open(CACHE)).match(HOME);
  if(!old)return (await got)||Response.error();
  return (await Promise.race([got,late(5000,null)]))||old;
}
/* iPhone 播影片和音樂時會一段一段要，要照它要的範圍回 */
async function part(req,res){
  const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range')||'');
  if(!m||(!m[1]&&!m[2]))return res;
  const b=await res.blob(),n=b.size,a=m[1]?+m[1]:Math.max(0,n-+m[2]),z=m[1]&&m[2]?Math.min(+m[2],n-1):n-1;
  if(a>z)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${n}`}});
  const type=res.headers.get('Content-Type')||'';
  return new Response(b.slice(a,z+1,type),{status:206,headers:{'Content-Type':type,'Content-Length':String(z-a+1),'Content-Range':`bytes ${a}-${z}/${n}`,'Accept-Ranges':'bytes'}});
}
async function file(req){
  const c=await caches.open(CACHE),hit=await c.match(req.url);
  if(hit)return part(req,hit);
  try{return await fetch(req)}catch(err){
    const small=req.url.replace('/ph/','/ph/s/'),s=!req.url.includes('/ph/s/')&&small!==req.url&&await c.match(small);
    if(s)return s;throw err;
  }
}
/* 字型在中國可能連不上，最多等 3 秒，拿不到就用手機內建字型，不要卡住整頁 */
async function font(req){
  const c=await caches.open(CACHE),hit=await c.match(req.url);if(hit)return hit;
  const none=()=>req.destination==='style'?new Response('',{headers:{'Content-Type':'text/css'}}):Response.error();
  const net=fetch(req.url,{mode:'cors',credentials:'omit'}).then(async r=>{if(r.ok)await c.put(req.url,r.clone()).catch(()=>{});return r}).catch(none);
  return Promise.race([net,late(3000).then(none)]);
}
self.addEventListener('fetch',e=>{
  const q=e.request;if(q.method!=='GET')return;
  if(q.mode==='navigate'){if(mine(q.url)){const net=fresh();e.waitUntil(net.catch(()=>{}));e.respondWith(open(net))}return}
  if(FONT.test(q.url)){e.respondWith(font(q));return}
  if(new URL(q.url).origin!==location.origin||q.cache==='no-store'||(q.referrer&&/^http/.test(q.referrer)&&!mine(q.referrer)))return;
  e.respondWith(file(q));
});
