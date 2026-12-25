const express=require('express'),path=require('path'),crypto=require('crypto');
const S=require('./lib/store'),M=require('./lib/mail'),{extract,missing}=require('./lib/extract'),{attachmentText}=require('./lib/attach');
const app=express();app.use(express.json({limit:'2mb'}));app.use(express.static(path.join(__dirname,'public')));
const wrap=f=>async(q,s)=>{try{await f(q,s)}catch(e){s.status(400).json({error:e.message})}};
const id=()=>crypto.randomBytes(4).toString('hex');
const creds=u=>{if(!u.mail)throw new Error('Connect your mailbox first');return{...u.mail,pass:S.dec(u.mail.pass)}};
const rfq=(u,i)=>u.rfqs.find(r=>r.id===i)||(()=>{throw new Error('RFQ not found')})();

const hash=(p,salt)=>crypto.scryptSync(p,salt,32).toString('hex');
const cookie=q=>Object.fromEntries((q.headers.cookie||'').split(';').map(c=>c.trim().split('=')).filter(x=>x[0]));
app.post('/api/signup',wrap((q,s)=>{const{email,password}=q.body;if(!/^\S+@\S+\.\S+$/.test(email||'')||(password||'').length<8)throw new Error('Valid email and a password of 8+ characters required');
 const e=email.toLowerCase();if(S.db.users[e])throw new Error('Account exists. Log in instead.');const salt=crypto.randomBytes(16).toString('hex');
 S.db.users[e]={email:e,salt,hash:hash(password,salt),mail:null,suppliers:[],rfqs:[]};login(s,e)}));
app.post('/api/login',wrap((q,s)=>{const e=(q.body.email||'').toLowerCase(),u=S.db.users[e];if(!u||hash(q.body.password||'',u.salt)!==u.hash)throw new Error('Wrong email or password');login(s,e)}));
function login(s,e){const t=crypto.randomBytes(24).toString('hex');S.db.sessions[t]={email:e,at:Date.now()};S.save();s.setHeader('Set-Cookie',`qf=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${process.env.NODE_ENV==='production'?'; Secure':''}`);s.json({ok:true})}
app.post('/api/logout',(q,s)=>{delete S.db.sessions[cookie(q).qf];S.save();s.setHeader('Set-Cookie','qf=; Path=/; Max-Age=0');s.json({ok:true})});
app.use('/api',(q,s,n)=>{const ses=S.db.sessions[cookie(q).qf];if(!ses)return s.status(401).json({error:'login'});q.u=S.db.users[ses.email];n()});
app.post('/api/mail/autodetect',wrap(async(q,s)=>s.json(await M.autodetect(q.body.email))));
app.post('/api/mail/test',wrap(async(q,s)=>s.json(await M.test(q.body))));
app.post('/api/mail/save',wrap(async(q,s)=>{const b=q.body;q.u.mail={...b,pass:S.enc(b.pass)};S.save();s.json({ok:true})}));
app.get('/api/mail',(q,s)=>s.json(q.u.mail?{...q.u.mail,pass:undefined,connected:true}:{connected:false}));

app.get('/api/state',(q,s)=>s.json({email:q.u.email,suppliers:q.u.suppliers,rfqs:q.u.rfqs,llm:!!process.env.LLM_API_KEY}));
app.post('/api/suppliers',wrap((q,s)=>{const l=q.body.list||[];for(const x of l){if(x.email&&!q.u.suppliers.find(y=>y.email===x.email.toLowerCase()))q.u.suppliers.push({name:x.name||x.email,email:x.email.toLowerCase(),category:x.category||'',site:x.site||undefined,snippet:x.snippet||undefined})}S.save();s.json(q.u.suppliers)}));
app.delete('/api/suppliers/:email',(q,s)=>{q.u.suppliers=q.u.suppliers.filter(x=>x.email!==q.params.email);S.save();s.json(q.u.suppliers)});

app.post('/api/discover',wrap(async(q,s)=>s.json(await require('./lib/discover').discover(q.body))));
app.post('/api/rfqs',wrap((q,s)=>{const b=q.body;if(!b.items?.trim())throw new Error('Add items');
 const r={id:id(),ref:'RFQ-'+Date.now().toString().slice(-6),category:b.category,items:b.items,notes:b.notes||'',location:b.location||'',due:b.due||'',company:b.company||'',
 invites:(b.suppliers||[]).map(e=>({email:e,status:'draft',sentAt:null,followups:0,quote:null,missing:[],messages:[]})),created:Date.now(),autoFollowup:!!b.autoFollowup,language:b.language||'English'};
 q.u.rfqs.unshift(r);S.save();s.json(r)}));
const mailText=(r,inv,sup,kind,miss,intro)=>{const n=sup?.name||inv.email;
 if(kind==='rfq')return`Dear ${n},\n\n${intro?intro+'\n\n':''}Please send us your best quotation for the following (ref ${r.ref}):\n\n${r.items.split('\n').filter(Boolean).map((l,i)=>`${i+1}. ${l}`).join('\n')}\n\nDelivery location: ${r.location||'TBC'}\nQuote needed by: ${r.due||'as soon as possible'}\n${r.notes?'Specs / requirements: '+r.notes+'\n':''}\nPlease include: unit price and currency, minimum order quantity, lead time, delivery cost, payment terms, quote validity, and any relevant certificates.\n\nPlease keep the reference ${r.ref} in the subject line when you reply.\n\nThank you,\n${r.company}`;
 if(kind==='followup')return`Dear ${n},\n\nA gentle reminder on our request ${r.ref}. Could you please share your quotation${r.due?' by '+r.due:' at your earliest convenience'}?\n\nThank you,\n${r.company}`;
 return`Dear ${n},\n\nThank you for your quotation on ${r.ref}. To complete our comparison, please confirm the following missing details:\n\n${miss.map(m=>'- '+m).join('\n')}\n\nThank you,\n${r.company}`};
// preview of drafts
app.get('/api/rfqs/:id/drafts',wrap(async(q,s)=>{const r=rfq(q.u,q.params.id);const C=require('./lib/compose');
 const out=await Promise.all(r.invites.filter(i=>i.status==='draft').map(async inv=>{const sup=q.u.suppliers.find(x=>x.email===inv.email)||{name:inv.email,email:inv.email};
  const intro=await C.intro({rfq:r,supplier:sup,language:r.language});
  return{email:inv.email,tailored:!!intro,subject:`Request for quotation ${r.ref}`,text:mailText(r,inv,sup,'rfq',null,intro)}}));S.save();s.json(out)}));
// APPROVED send (user clicked send in UI)
app.post('/api/rfqs/:id/send',wrap(async(q,s)=>{const r=rfq(q.u,q.params.id),c=creds(q.u),res=[];
 for(const inv of r.invites.filter(i=>i.status==='draft')){const text=(q.body.edits||{})[inv.email]||mailText(r,inv,q.u.suppliers.find(x=>x.email===inv.email),'rfq');
  try{await M.send(c,{to:inv.email,subject:`Request for quotation ${r.ref}`,text});inv.status='sent';inv.sentAt=Date.now();res.push({email:inv.email,ok:true})}catch(e){res.push({email:inv.email,error:e.message})}
  await new Promise(z=>setTimeout(z,1500))}S.save();s.json(res)}));
async function followup(u,r,inv,c){await M.send(c,{to:inv.email,subject:`Re: Request for quotation ${r.ref}`,text:mailText(r,inv,u.suppliers.find(x=>x.email===inv.email),'followup')});inv.followups++;inv.lastFollowup=Date.now()}
app.post('/api/rfqs/:id/followup/:email',wrap(async(q,s)=>{const r=rfq(q.u,q.params.id);await followup(q.u,r,r.invites.find(i=>i.email===q.params.email),creds(q.u));S.save();s.json({ok:true})}));
app.post('/api/rfqs/:id/rerequest/:email',wrap(async(q,s)=>{const r=rfq(q.u,q.params.id),inv=r.invites.find(i=>i.email===q.params.email);
 await M.send(creds(q.u),{to:inv.email,subject:`Re: Request for quotation ${r.ref}`,text:q.body.text||mailText(r,inv,null,'rerequest',inv.missing)});inv.status='rerequested';S.save();s.json({ok:true})}));
app.get('/api/rfqs/:id/rerequest/:email/draft',wrap((q,s)=>{const r=rfq(q.u,q.params.id),inv=r.invites.find(i=>i.email===q.params.email);s.json({text:mailText(r,inv,q.u.suppliers.find(x=>x.email===inv.email),'rerequest',inv.missing)})}));
// read inbox
async function sync(u,r){const msgs=await M.fetchByRef(creds(u),r.ref);let n=0;
 for(const m of msgs){const inv=r.invites.find(i=>i.email===m.from);if(!inv||inv.messages.includes(m.messageId))continue;
  let text=m.text;for(const a of m.attachments)text+='\n'+await attachmentText(a);
  const q=await extract(text);inv.quote=inv.quote?mergeQ(inv.quote,q):q;inv.missing=missing(inv.quote);inv.status=inv.missing.length?'incomplete':'complete';inv.messages.push(m.messageId);inv.lastReply=Date.now();n++}
 S.save();return n}
const mergeQ=(a,b)=>{const o={...a};for(const k in b)if(b[k]&&(!a[k]||typeof b[k]!=='object'||b[k].value!==undefined||k==='currency'))o[k]=b[k];return o};
app.post('/api/rfqs/:id/sync',wrap(async(q,s)=>s.json({newReplies:await sync(q.u,rfq(q.u,q.params.id)),rfq:rfq(q.u,q.params.id)})));
// manual paste (calls / WhatsApp / offline replies)
app.post('/api/rfqs/:id/manual/:email',wrap(async(q,s)=>{const r=rfq(q.u,q.params.id),inv=r.invites.find(i=>i.email===q.params.email);
 const x=await extract(q.body.text);inv.quote=inv.quote?mergeQ(inv.quote,x):x;inv.missing=missing(inv.quote);inv.status=inv.missing.length?'incomplete':'complete';S.save();s.json(inv)}));
app.patch('/api/rfqs/:id/quote/:email',wrap((q,s)=>{const r=rfq(q.u,q.params.id),inv=r.invites.find(i=>i.email===q.params.email);inv.quote=inv.quote||{};
 const{field,value}=q.body;inv.quote[field]={value,source:'edited by buyer',confidence:1};if(field==='price'){inv.quote.priceNum=parseFloat(String(value).replace(/[^\d.]/g,''))||null}
 if(field==='currency')inv.quote.currency={value}.value;inv.missing=missing(inv.quote);inv.status=inv.missing.length?'incomplete':'complete';S.save();s.json(inv)}));
// scheduler: auto follow-ups (only RFQs with autoFollowup on): 48h and 96h
setInterval(async()=>{for(const u of Object.values(S.db.users)){if(!u.mail)continue;for(const r of u.rfqs.filter(x=>x.autoFollowup))for(const inv of r.invites){
 if(inv.status!=='sent')continue;const age=(Date.now()-inv.sentAt)/36e5;
 try{if(age>=48&&inv.followups===0||age>=96&&inv.followups===1){await followup(u,r,inv,creds(u));S.save()}else if(age>=144&&inv.followups>=2){inv.status='no response';S.save()}}catch(e){console.warn('followup',e.message)}}}},36e5);
const port=process.env.PORT||3000;app.listen(port,()=>console.log('QuoteFlow running on http://localhost:'+port));
