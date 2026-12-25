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
async function exa(q,num){const k=process.env.EXA_API_KEY;if(!k)return [];
 const r=await fetch('https://api.exa.ai/search',{method:'POST',headers:{'x-api-key':k,'content-type':'application/json'},body:JSON.stringify({query:q,numResults:num,type:'auto'})});
 if(!r.ok)throw new Error('Exa '+r.status);return ((await r.json()).results||[]).map(o=>({link:o.url,title:o.title,snippet:''}))}
const DIRS=['alibaba.com','made-in-china.com','indiamart.com','thomasnet.com','kompass.com','globalsources.com','ec21.com'];
async function discover({keywords,location,gl}){if(!keywords)throw new Error('Enter what you need, e.g. API 6D gate valves');
 if(!process.env.SERPER_API_KEY&&!process.env.EXA_API_KEY)throw new Error('Supplier search is not set up yet (add SERPER_API_KEY or EXA_API_KEY on the server).');
 const loc=location||'';const q=`${keywords} supplier ${loc} contact email`.trim();
 const jobs=[];
 if(process.env.SERPER_API_KEY){jobs.push(serper(q,10,gl));jobs.push(serper(`${keywords} manufacturer distributor ${loc}`.trim(),10,gl));
  jobs.push(serper(`${keywords} ${loc} (${DIRS.slice(0,4).map(d=>'site:'+d).join(' OR ')})`.trim(),10,gl))}
 if(process.env.EXA_API_KEY)jobs.push(exa(`Companies that supply ${keywords} ${loc}`.trim(),10));
 const settled=await Promise.allSettled(jobs);const errs=settled.filter(x=>x.status==='rejected').map(x=>x.reason.message);
 const all=settled.flatMap(x=>x.status==='fulfilled'?x.value:[]);if(!all.length&&errs.length)throw new Error(errs[0]);
 const seen=new Set(),res=[];for(const o of all){if(!o.link||SKIP.test(o.link))continue;let u;try{u=new URL(o.link)}catch{continue}
  const dir=DIRS.some(d=>u.hostname.endsWith(d));const key=dir?o.link:u.hostname.replace(/^www\./,'');if(seen.has(key))continue;seen.add(key);res.push({o,u,dir})}
 const out=await Promise.all(res.slice(0,18).map(async({o,u,dir})=>{
  const pages=dir?[o.link]:[o.link,u.origin+'/contact',u.origin+'/contact-us'];const txt=(await Promise.all(pages.map(html))).join('\n');
  const em=dir?[]:emails(txt+' '+(o.snippet||''),u.hostname);
  return{name:(o.title||u.hostname).replace(/\s*[|\-–].*$/,'').slice(0,80)||u.hostname,site:dir?o.link:u.origin,snippet:o.snippet||'',emails:em,source:dir?'directory':'web'}}));
 return out}
async function aiFilter(list,keywords,location){const key=process.env.LLM_API_KEY;if(!key||!list.length)return list;
 try{const items=list.map((x,i)=>`${i}. ${x.name} | ${x.site} | ${(x.snippet||'').slice(0,160)} | email: ${x.emails[0]||'none'}`).join('\n');
  const url=process.env.LLM_BASE_URL||'https://api.openai.com/v1';
  const r=await fetch(url+'/chat/completions',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},signal:AbortSignal.timeout(25000),body:JSON.stringify({model:process.env.LLM_MODEL||'gpt-4o-mini',response_format:{type:'json_object'},messages:[{role:'system',content:'You screen search results for a buyer looking for suppliers. For each numbered result decide if it is a real company that could SELL the requested product (manufacturer, distributor, dealer, trader). Mark false for directories/lists, articles, standards bodies, marketplaces list pages, job sites, and generic or non-company email addresses (press@, google, no-reply). Also give relevance 1-5. Return JSON {"results":[{"i":number,"supplier":boolean,"score":number,"reason":"max 8 words"}]}. Use only the given text.'},{role:'user',content:`Buyer needs: ${keywords} ${location||''}\n\n${items}`}]})});
  if(!r.ok)throw new Error('LLM '+r.status);const j=JSON.parse((await r.json()).choices[0].message.content);const m=new Map((j.results||[]).map(x=>[x.i,x]));
  return list.map((x,i)=>({...x,ai:m.get(i)||null})).filter(x=>!x.ai||x.ai.supplier!==false).sort((a,b)=>(b.ai?.score||0)-(a.ai?.score||0))}
 catch(e){console.warn('aiFilter',e.message);return list}}
const _d=discover;async function discoverRanked(a){return aiFilter(await _d(a),a.keywords,a.location)}
module.exports={discover:discoverRanked,aiFilter};
