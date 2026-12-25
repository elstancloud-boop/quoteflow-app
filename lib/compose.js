const FREE=/^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|aol|proton|protonmail|mail|gmx|zoho|yandex|qq|163)\./i;
const strip=h=>h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&amp;/g,' ').replace(/\s+/g,' ').trim();
async function get(u){try{const r=await fetch(u,{signal:AbortSignal.timeout(6000),headers:{'user-agent':'Mozilla/5.0 (compatible; QuoteFlowBot/1.0)'}});if(!r.ok)return '';return (await r.text()).slice(0,300000)}catch{return ''}}
// Build/cached a short profile of the supplier from its website
async function profile(sup){if(sup.about!==undefined)return sup.about;
 let site=sup.site;if(!site){const d=(sup.email||'').split('@')[1]||'';if(d&&!FREE.test(d))site='https://'+d}
 if(!site){sup.about='';return ''}
 const home=await get(site);const title=(home.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'';
 const meta=(home.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)||home.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description/i)||[])[1]||'';
 let about='';for(const p of ['/about','/about-us','/products']){const t=strip(await get(new URL(p,site).href));if(t.length>200){about=t.slice(0,700);break}}
 const body=about||strip(home).slice(0,700);
 sup.about=[`Website: ${site}`,title&&`Title: ${strip(title)}`,meta&&`Description: ${meta}`,sup.snippet&&`Search snippet: ${sup.snippet}`,body&&`Page text: ${body}`].filter(Boolean).join('\n').slice(0,1800);return sup.about}
async function llm(messages){const key=process.env.LLM_API_KEY;if(!key)return null;
 const url=process.env.LLM_BASE_URL||'https://api.openai.com/v1';
 const r=await fetch(url+'/chat/completions',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},signal:AbortSignal.timeout(30000),body:JSON.stringify({model:process.env.LLM_MODEL||'gpt-4o-mini',temperature:0.4,messages})});
 if(!r.ok)throw new Error('LLM '+r.status);return (await r.json()).choices[0].message.content.trim()}
// Returns a short tailored opening paragraph, or null (fallback to plain template)
async function intro({rfq,supplier,language}){
 const about=await profile(supplier);if(!process.env.LLM_API_KEY||!about)return null;
 const items=rfq.items.split('\n').filter(Boolean).slice(0,8).join('; ');
 try{const t=await llm([{role:'system',content:`You write the opening paragraph of a request-for-quotation email from a buyer to ONE specific supplier. Rules: 2 to 3 sentences, plain professional tone, no flattery, no marketing language. Mention one or two concrete things from the supplier's own website info that make them relevant to what the buyer needs (their products, specialty or market). Use only facts in the supplier info; never invent products, certifications, prices or claims. If the supplier info does not clearly match the request, simply say the buyer is requesting quotations from suppliers in this category. State that the buyer is requesting a quotation. Do not include a greeting, sign-off, item list or requirements (they are added separately). Write in ${language||'English'}. Output only the paragraph.`},
  {role:'user',content:`Buyer company: ${rfq.company||'(not given)'}\nCategory: ${rfq.category||''}\nItems needed: ${items}\nDelivery location: ${rfq.location||'n/a'}\n\nSupplier: ${supplier.name}\n${about}`}]);
  return t&&t.length<900?t:null}catch(e){console.warn('compose',e.message);return null}}
module.exports={intro,profile};
