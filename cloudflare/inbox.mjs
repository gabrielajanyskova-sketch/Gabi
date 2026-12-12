import PostalMime from 'postal-mime';
import {json} from './plan.mjs';
import {analyze} from './ai.mjs';
const MAX_RAW=2_000_000, MAX_BODY=14000, RETENTION_DAYS=14, MAX_MESSAGES=100;
const enc=new TextEncoder();
const domainFor=env=>typeof env.INBOX_DOMAIN==='string'&&/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(env.INBOX_DOMAIN)?env.INBOX_DOMAIN:'';
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');
const cutoff=()=>new Date(Date.now()-RETENTION_DAYS*86400000).toISOString();
const alias=(row,domain)=>row?'gabi-'+row.token+'@'+domain:null;
const clean=(v,n)=>typeof v==='string'?v.replace(/\u0000/g,'').trim().slice(0,n):'';
async function digest(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))),b=>b.toString(16).padStart(2,'0')).join('')}
export async function cleanupInbox(env){if(env.DB)await env.DB.prepare('DELETE FROM inbox_messages WHERE received_at < ?').bind(cutoff()).run()}
export async function handleInbox(req,env,user){
 if(!user)return json({error:'Přihlášení je nutné.'},401);
 const domain=domainFor(env);
 if(!env.DB||!domain)return json({available:false,error:'Příjem e-mailů ještě není nastaven.'},503);
 try{
  if(req.method==='GET'){
   const a=await env.DB.prepare('SELECT token,auto_ai FROM inbox_accounts WHERE user_id=?').bind(user.id).first();
   const rows=await env.DB.prepare('SELECT id,sender,subject,body,received_at,suggestions,ai_status FROM inbox_messages WHERE user_id=? AND received_at>=? ORDER BY received_at DESC LIMIT 50').bind(user.id,cutoff()).all();
   return json({available:true,address:alias(a,domain),autoAI:!!a?.auto_ai,aiAvailable:!!env.OPENAI_API_KEY,messages:rows.results.map(x=>({...x,suggestions:x.suggestions?JSON.parse(x.suggestions):null}))});
  }
  if(req.method!=='POST')return json({error:'Nepodporovaná metoda.'},405);
  if(req.headers.get('origin')!==new URL(req.url).origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Neplatný původ nebo formát.'},403);
  const raw=await req.text();if(raw.length>2000)return json({error:'Neplatná data.'},400);
  let payload;try{payload=JSON.parse(raw)}catch{return json({error:'Neplatná data.'},400)}
  if(payload.action==='create'){
   await env.DB.prepare('INSERT INTO inbox_accounts(user_id,token,created_at) VALUES (?,?,?) ON CONFLICT(user_id) DO NOTHING').bind(user.id,token(),new Date().toISOString()).run();
   const a=await env.DB.prepare('SELECT token,auto_ai FROM inbox_accounts WHERE user_id=?').bind(user.id).first();
   return json({address:alias(a,domain),autoAI:!!a.auto_ai});
  }
  if(payload.action==='revoke'){
   await env.DB.prepare('DELETE FROM inbox_accounts WHERE user_id=?').bind(user.id).run();
   return json({revoked:true});
  }
  if(payload.action==='autoAI'&&typeof payload.enabled==='boolean'){
   if(payload.enabled&&!env.OPENAI_API_KEY)return json({error:'AI zatím není nastavena.'},503);
   const r=await env.DB.prepare('UPDATE inbox_accounts SET auto_ai=? WHERE user_id=?').bind(payload.enabled?1:0,user.id).run();
   return r.meta.changes===1?json({autoAI:payload.enabled}):json({error:'Nejdříve vytvoř adresu.'},409);
  }
  if(payload.action==='delete'&&typeof payload.id==='string'&&/^[a-f0-9]{36}$/.test(payload.id)){
   const r=await env.DB.prepare('DELETE FROM inbox_messages WHERE id=? AND user_id=?').bind(payload.id,user.id).run();
   return r.meta.changes?json({deleted:true}):json({error:'Zpráva nebyla nalezena.'},404);
  }
  return json({error:'Neplatná akce.'},400);
 }catch{return json({error:'Schránka je dočasně nedostupná.'},503)}
}
export async function receiveEmail(message,env,{parse=raw=>PostalMime.parse(raw,{maxNestingDepth:12,maxHeadersSize:32768}),analyzer=analyze}={}){
 const domain=domainFor(env),to=String(message.to||'').toLowerCase(),m=to.match(/^gabi-([a-f0-9]{36})@(.+)$/);
 if(!domain||!env.DB||!m||m[2]!==domain){message.setReject('Unknown GABI recipient');return}
 // Recipient capability is random, scoped to one user; sender/headers are never trusted as authorization.
 const account=await env.DB.prepare('SELECT user_id,auto_ai FROM inbox_accounts WHERE token=?').bind(m[1]).first();
 if(!account){message.setReject('Unknown GABI recipient');return}
 if(!Number.isFinite(message.rawSize)||message.rawSize>MAX_RAW){message.setReject('Message too large');return}
 let mail;try{
  const raw=await new Response(message.raw).arrayBuffer();
  if(raw.byteLength>MAX_RAW){message.setReject('Message too large');return}
  mail=await parse(raw);
 }catch{message.setReject('Unable to read message');return}
 const body=clean(mail.text,MAX_BODY),subject=clean(mail.subject,250)||'(Bez předmětu)',sender=clean(mail.from?.address,254);
 // No HTML execution, remote images, attachments or embedded commands are retained.
 if(!body){message.setReject('Please forward a plain text email');return}
 const id=token(),fingerprint=await digest(sender+'\0'+subject+'\0'+body),received=new Date().toISOString();
 const r=await env.DB.prepare('INSERT INTO inbox_messages(id,user_id,fingerprint,sender,subject,body,received_at,ai_status) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM inbox_messages WHERE user_id=? AND received_at>=?)<? ON CONFLICT(user_id,fingerprint) DO NOTHING').bind(id,account.user_id,fingerprint,sender,subject,body,received,account.auto_ai&&env.OPENAI_API_KEY?'pending':'not_requested',account.user_id,cutoff(),MAX_MESSAGES).run();
 if(!r.meta.changes){const duplicate=await env.DB.prepare('SELECT id FROM inbox_messages WHERE user_id=? AND fingerprint=?').bind(account.user_id,fingerprint).first();if(!duplicate)message.setReject('GABI inbox is full');return;}
 // Explicit opt-in only: AI returns suggestions, never performs writes or external actions.
 if(account.auto_ai&&env.OPENAI_API_KEY){
   let suggestions=null,status='failed';
   try{
    const req=new Request('https://gabi.internal/api/analyze',{method:'POST',headers:{origin:'https://gabi.internal','content-type':'application/json'},body:JSON.stringify({mode:'message',text:subject+'\n'+body})});
    const result=await analyzer(req,env,{id:account.user_id});if(result.ok){const data=await result.json();if(Array.isArray(data.items)){suggestions=JSON.stringify(data.items);status='ready'}}else if(result.status===429)status='limit';
   }catch{}
   await env.DB.prepare('UPDATE inbox_messages SET suggestions=?,ai_status=? WHERE id=? AND user_id=?').bind(suggestions,status,id,account.user_id).run();
 }
}
