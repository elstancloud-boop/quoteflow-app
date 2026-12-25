const nodemailer=require('nodemailer'),{ImapFlow}=require('imapflow'),{simpleParser}=require('mailparser'),dns=require('dns').promises;
const PRESETS={'gmail.com':['imap.gmail.com',993,'smtp.gmail.com',465,'Needs an App Password (Google account > Security > App passwords).'],'googlemail.com':['imap.gmail.com',993,'smtp.gmail.com',465,''],
'outlook.com':['outlook.office365.com',993,'smtp.office365.com',587,'Microsoft may require OAuth or an app password.'],'hotmail.com':['outlook.office365.com',993,'smtp.office365.com',587,''],
'yahoo.com':['imap.mail.yahoo.com',993,'smtp.mail.yahoo.com',465,'Needs an App Password.'],'zoho.com':['imap.zoho.com',993,'smtp.zoho.com',465,''],'icloud.com':['imap.mail.me.com',993,'smtp.mail.me.com',587,'']};
async function autodetect(email){const d=email.split('@')[1]?.toLowerCase();if(!d)throw new Error('Invalid email');
 if(PRESETS[d]){const p=PRESETS[d];return{imapHost:p[0],imapPort:p[1],smtpHost:p[2],smtpPort:p[3],note:p[4]}}
 let mx=[];try{mx=(await dns.resolveMx(d)).map(m=>m.exchange.toLowerCase())}catch{}
 const m=mx.join(' ');
 if(/google|googlemail/.test(m))return{...(({imapHost,imapPort,smtpHost,smtpPort})=>({imapHost,imapPort,smtpHost,smtpPort}))(autodetect.g),note:'Google Workspace: use an App Password.'};
 if(/outlook\.com|protection\.outlook/.test(m))return{imapHost:'outlook.office365.com',imapPort:993,smtpHost:'smtp.office365.com',smtpPort:587,note:'Microsoft 365: IMAP/SMTP auth may need enabling by your IT admin.'};
 if(/zoho/.test(m))return{imapHost:'imap.zoho.com',imapPort:993,smtpHost:'smtp.zoho.com',smtpPort:465,note:'Zoho (use .eu/.in host if your account is there).'};
 return{imapHost:'mail.'+d,imapPort:993,smtpHost:'mail.'+d,smtpPort:465,note:'Guess for cPanel-style hosting. Confirm host names with your email provider.'}}
autodetect.g={imapHost:'imap.gmail.com',imapPort:993,smtpHost:'smtp.gmail.com',smtpPort:465};
const imap=c=>new ImapFlow({host:c.imapHost,port:+c.imapPort,secure:+c.imapPort===993,auth:{user:c.user,pass:c.pass},logger:false});
const smtp=c=>nodemailer.createTransport({host:c.smtpHost,port:+c.smtpPort,secure:+c.smtpPort===465,auth:{user:c.user,pass:c.pass}});
async function test(c){const r={imap:'ok',smtp:'ok'};
 try{const i=imap(c);await i.connect();await i.logout()}catch(e){r.imap='Failed: '+e.message}
 try{await smtp(c).verify()}catch(e){r.smtp='Failed: '+e.message}return r}
async function send(c,{to,subject,text,inReplyTo}){return smtp(c).sendMail({from:`"${c.fromName||c.user}" <${c.user}>`,to,subject,text,headers:inReplyTo?{'In-Reply-To':inReplyTo}:{}})}
// fetch recent INBOX messages whose subject contains the reference code
async function fetchByRef(c,ref,sinceDays=30){const i=imap(c);await i.connect();const out=[];
 try{const lock=await i.getMailboxLock('INBOX');try{const since=new Date(Date.now()-sinceDays*864e5);
  const uids=await i.search({since,subject:ref});
  for(const uid of uids){const m=await i.fetchOne(uid,{source:true},{uid:true});const p=await simpleParser(m.source);
   out.push({messageId:p.messageId,from:(p.from?.value?.[0]?.address||'').toLowerCase(),subject:p.subject,date:p.date,text:p.text||'',attachments:(p.attachments||[]).map(a=>({name:a.filename,type:a.contentType,content:a.content}))})}
 }finally{lock.release()}}finally{await i.logout()}return out}
module.exports={autodetect,test,send,fetchByRef};
