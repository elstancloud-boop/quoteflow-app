const EMAIL=/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const BAD=/\.(png|jpe?g|gif|svg|webp|css|js)$|example\.|sentry|wixpress|yourname|yourdomain|domain\.com|noreply|no-reply|@2x/i;
const SKIP=/(facebook|linkedin|instagram|twitter|youtube|wikipedia|pinterest|tiktok)\./i;
async function serper(q,num,gl){const k=process.env.SERPER_API_KEY;if(!k)throw new Error('Supplier search is not set up yet (SERPER_API_KEY missing on the server).');
 const r=await fetch('https://google.serper.dev/search',{method:'POST',headers:{'X-API-KEY':k,'content-type':'application/json'},body:JSON.stringify({q,num,...(gl?{gl}:{})})});
 if(!r.ok)throw new Error('Search failed ('+r.status+')');return (await r.json()).organic||[]}
async function html(u){try{const r=await fetch(u,{signal:AbortSignal.timeout(6000),headers:{'user-agent':'Mozilla/5.0 (compatible; QuoteFlowBot/1.0)'},redirect:'follow'});
 if(!r.ok||!/html|text/.test(r.headers.get('content-type')||''))return '';return (await r.text()).slice(0,400000)}catch{return ''}}
function emails(t,host){const set=new Set((t.replace(/&#64;|\[at\]|\(at\)/gi,'@').match(EMAIL)||[]).map(e=>e.toLowerCase()).filter(e=>!BAD.test(e)));
 const root=host.replace(/^www\./,'');return [...set].sort((a,b)=>(b.endsWith(root)?1:0)-(a.endsWith(root)?1:0)).slice(0,3)}
async function discover({keywords,location,gl}){if(!keywords)throw new Error('Enter what you need, e.g. API 6D gate valves');
 const q=`${keywords} supplier ${location||''} contact email`.trim();
 const res=(await serper(q,10,gl)).filter(o=>o.link&&!SKIP.test(o.link)).slice(0,10);
 const out=await Promise.all(res.map(async o=>{let u;try{u=new URL(o.link)}catch{return null}
  const pages=[o.link,u.origin+'/contact',u.origin+'/contact-us'];const txt=(await Promise.all(pages.map(html))).join('\n');
  const em=emails(txt+' '+(o.snippet||''),u.hostname);return{name:(o.title||u.hostname).replace(/\s*[|\-–].*$/,'').slice(0,80)||u.hostname,site:u.origin,snippet:o.snippet||'',emails:em}}));
 return out.filter(Boolean)}
module.exports={discover};
