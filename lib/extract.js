const CUR='USD|NGN|EUR|GBP|CNY|AED|₦|\\$|€|£';
const CUR_RE=new RegExp(`((?:${CUR})\\s?[\\d,]+(?:\\.\\d+)?|[\\d,]+(?:\\.\\d+)?\\s?(?:USD|NGN|EUR|GBP|CNY|AED))`,'i');
const norm=c=>({'$':'USD','₦':'NGN','€':'EUR','£':'GBP'}[c]||c.toUpperCase());
function stripQuoted(t){const out=[];for(const l of t.split(/\r?\n/)){if(/^\s*>/.test(l)||/^On .+wrote:\s*$/i.test(l)||/^-{2,}\s*Original Message/i.test(l))break;out.push(l)}return out.join('\n')}
function first(t,res){for(const re of res){const m=t.match(re);if(m)return{value:(m[1]||m[0]).trim(),source:m[0].trim()}}return null}
function extractRegex(raw){const t=stripQuoted(raw);
 const price=first(t,[new RegExp(`(?:unit price|price|rate|cost)[^\\d\\n]{0,25}(${CUR_RE.source})`,'i'),new RegExp(`(${CUR_RE.source})\\s*(?:per|/|each)`,'i'),CUR_RE]);
 const f={price,
  moq:first(t,[/(?:moq|minimum order(?: quantity)?)[^\d\n]{0,15}(\d+(?:,\d{3})*)/i]),
  lead:first(t,[/(?:lead time|delivery|deliver(?:y|ed)? (?:in|within)|ready in)[^\d\n]{0,20}(\d+\s*(?:-\s*\d+\s*)?(?:days?|weeks?|months?))/i,/(\d+\s*(?:days?|weeks?))\s*(?:lead|delivery)/i]),
  payment:first(t,[/(?:payment(?: terms)?)[:\s-]+([^.\n,;]{3,50})/i,/(\d+%\s*(?:advance|upfront|deposit)[^.\n]{0,30})/i,/(net\s?\d+)/i]),
  validity:first(t,[/(?:valid(?:ity)?(?: for)?|validity)[^\d\n]{0,12}(\d+\s*(?:days?|weeks?))/i]),
  freight:first(t,[new RegExp(`(?:freight|shipping|delivery (?:cost|charge))[^\\d\\n]{0,20}(${CUR_RE.source}|\\d[\\d,]*)`,'i'),/(free (?:delivery|shipping)|delivery included|freight included)/i]),
  certs:first(t,[/((?:API|ISO|CE|NCDMB|SON)[\s-]?[\w\d:\/]*(?:[^.\n]{0,40})?(?:certif\w*|approved|registered|compliant))/i])};
 const out={};for(const k in f)out[k]=f[k]?{value:f[k].value,source:f[k].source,confidence:0.6}:null;
 if(out.price){const m=out.price.value.match(new RegExp(CUR,'i'));out.currency=m?norm(m[0]):null;out.priceNum=parseFloat(out.price.value.replace(/[^\d.]/g,''))||null}
 return out}
async function extractLLM(raw){const key=process.env.LLM_API_KEY;if(!key)return null;
 const url=process.env.LLM_BASE_URL||'https://api.openai.com/v1';const model=process.env.LLM_MODEL||'gpt-4o-mini';
 const r=await fetch(url+'/chat/completions',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify({model,response_format:{type:'json_object'},messages:[{role:'system',content:'Extract a supplier quotation from the email. Return JSON with keys price,moq,lead,payment,validity,freight,certs; each is null or {"value":string,"source":exact quote from email,"confidence":0-1}. Also "currency" (ISO code or null) and "priceNum" (number or null). Never guess; use null if absent.'},{role:'user',content:stripQuoted(raw).slice(0,12000)}]})});
 if(!r.ok)throw new Error('LLM '+r.status);const j=await r.json();return JSON.parse(j.choices[0].message.content)}
async function extract(raw){let o=null;try{o=await extractLLM(raw)}catch(e){console.warn('LLM failed, using rules:',e.message)}return o||extractRegex(raw)}
const REQUIRED=[['price','unit price'],['currency','currency'],['lead','lead time'],['payment','payment terms'],['validity','quote validity']];
function missing(q){return REQUIRED.filter(([k])=>!q[k]||(q[k].value===undefined&&typeof q[k]==='object'&&!Object.keys(q[k]).length)).map(x=>x[1])}
module.exports={extract,extractRegex,missing,stripQuoted};
