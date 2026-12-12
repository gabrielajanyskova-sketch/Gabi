import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleInbox,receiveEmail,cleanupInbox} from '../inbox.mjs';
const db=new DatabaseSync(':memory:');
for(const name of ['0001_plans.sql','0002_inbox.sql'])db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
const DB={
 prepare(sql){return {bind(...args){return {
  async first(){return db.prepare(sql).get(...args)||null},
  async all(){return {results:db.prepare(sql).all(...args)}},
  async run(){return {meta:{changes:db.prepare(sql).run(...args).changes}}}
 }}}}
};
const env={DB,INBOX_DOMAIN:'inbox.example.test'};
const get=()=>new Request('https://gabi.example/api/inbox');
const post=(body,origin='https://gabi.example')=>new Request('https://gabi.example/api/inbox',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
const a={id:'user-a'},b={id:'user-b'};
const mail=(to,subject='=?UTF-8?Q?=C5=A0koln=C3=AD_v=C3=BDlet?=',text='Zaplatit 350 K=C4=8D do 16.12.')=>{
 const raw=new TextEncoder().encode('From: School <school@example.cz>\r\nTo: '+to+'\r\nSubject: '+subject+'\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n'+text);
 return {to,rawSize:raw.byteLength,raw:new Blob([raw]).stream(),reject:null,setReject(v){this.reject=v}};
};
test('isolated random recipient aliases, real MIME decoding, duplicate delivery, and authenticated retrieval',async()=>{
 assert.equal((await handleInbox(get(),env,null)).status,401);
 assert.equal((await handleInbox(get(),{DB},a)).status,503);
 assert.equal((await handleInbox(post({action:'create'},'https://bad.example'),env,a)).status,403);
 const as=await (await handleInbox(post({action:'create'}),env,a)).json();const bs=await (await handleInbox(post({action:'create'}),env,b)).json();
 assert.match(as.address,/^gabi-[a-f0-9]{36}@inbox\.example\.test$/);assert.notEqual(as.address,bs.address);
 const msg=mail(as.address);await receiveEmail(msg,env);assert.equal(msg.reject,null);await receiveEmail(mail(as.address),env);
 const aa=await (await handleInbox(get(),env,a)).json();assert.equal(aa.messages.length,1);assert.equal(aa.messages[0].subject,'Školní výlet');assert.equal(aa.messages[0].body,'Zaplatit 350 Kč do 16.12.');
 assert.equal((await (await handleInbox(get(),env,b)).json()).messages.length,0);
 assert.equal((await handleInbox(post({action:'delete',id:aa.messages[0].id}),env,b)).status,404);
 const unknown=mail('gabi-'+'0'.repeat(36)+'@inbox.example.test');await receiveEmail(unknown,env);assert.equal(unknown.reject,'Unknown GABI recipient');
 const other=mail(as.address.replace('inbox.example.test','other.example.test'));await receiveEmail(other,env);assert.equal(other.reject,'Unknown GABI recipient');
 assert.equal((await handleInbox(post({action:'autoAI',enabled:true}),env,a)).status,503);
 const configured={...env,OPENAI_API_KEY:'fixture-only'};
 assert.equal((await handleInbox(post({action:'autoAI',enabled:true}),configured,a)).status,200);
 let analyzed=0;await receiveEmail(mail(as.address,'Druhy dopis','Pripravit tasticku.'),configured,{analyzer:async(req,e,user)=>{assert.equal(user.id,a.id);const body=await req.json();assert.match(body.text,/Pripravit/);analyzed++;return Response.json({items:[{kind:'task',title:'Pripravit tasku',date:''}]})}});
 assert.equal(analyzed,1);
 const newer=(await (await handleInbox(get(),env,a)).json()).messages.find(x=>x.subject==='Druhy dopis');assert.equal(newer.ai_status,'ready');assert.equal(newer.suggestions[0].title,'Pripravit tasku');
 assert.equal(db.prepare('SELECT count(*) n FROM plans').get().n,0);
 assert.equal((await handleInbox(post({action:'delete',id:newer.id}),env,a)).status,200);
 db.prepare('UPDATE inbox_messages SET received_at=?').run('2000-01-01T00:00:00.000Z');await cleanupInbox(env);assert.equal(db.prepare('SELECT count(*) n FROM inbox_messages').get().n,0);
});
