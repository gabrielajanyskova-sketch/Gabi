import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { authenticate } from "../identity.mjs";
import { handlePlan } from "../plan.mjs";
import worker from "../index.mjs";
const issuer="https://sample-team.cloudflareaccess.com";
const env={ACCESS_ISSUER:issuer,ACCESS_AUD:"gabi-audience"};
const now=Math.floor(Date.now()/1000);
const keys=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",keys.publicKey),kid:"test-1",alg:"RS256",use:"sig"};
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
async function makeToken(extra={}){
 const h=encode({alg:"RS256",kid:"test-1"}),p=encode({iss:issuer,aud:[env.ACCESS_AUD],exp:now+900,nbf:now-10,sub:"user-1",email:"test@example.com",type:"app",...extra});
 const s=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",keys.privateKey,new TextEncoder().encode(h+"."+p));
 return h+"."+p+"."+Buffer.from(s).toString("base64url");
}
const request=token=>new Request("https://gabi.example/api/plan",{headers:{"cf-access-jwt-assertion":token}});
const fetcher=async url=>{assert.equal(url,issuer+"/cdn-cgi/access/certs");return Response.json({keys:[jwk]})};
test("auth accepts signed app token and rejects expired, wrong audience, forged, missing",async()=>{
 const opt={fetcher,now};const good=await makeToken();
 const user=await authenticate(request(good),env,opt);assert.match(user.id,/^[a-f0-9]{64}$/);
 assert.equal(await authenticate(request(await makeToken({aud:["other"]})),env,opt),null);
 assert.equal(await authenticate(request(await makeToken({exp:now-1})),env,opt),null);
 assert.equal(await authenticate(request(await makeToken({nbf:now+100})),env,opt),null);
 const parts=good.split(".");parts[1]=encode({iss:issuer,aud:[env.ACCESS_AUD],exp:now+900,sub:"forged",email:"test@example.com"});
 assert.equal(await authenticate(request(parts.join(".")),env,opt),null);
 assert.equal(await authenticate(new Request("https://gabi.example/",{headers:{"cf-access-authenticated-user-email":"test@example.com"}}),env,opt),null);
});
test("unconfigured deployment fails closed",async()=>{
 const res=await worker.fetch(new Request("https://gabi.example/planner.html"),{});assert.equal(res.status,401);
});
const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("../migrations/0001_plans.sql",import.meta.url),"utf8"));
const DB={prepare(sql){return {bind(...args){return {async first(){return db.prepare(sql).get(...args)||null},async run(){return {meta:{changes:db.prepare(sql).run(...args).changes}}}}}}}};
const data={tasks:[{id:"t1",title:"Test"}],events:[],shopping:[],absences:[]};
const put=(account,revision,origin="https://gabi.example")=>new Request("https://gabi.example/api/plan",{method:"PUT",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({account,revision,plan:data})});
test("D1 stores separate users and rejects stale revisions and cross-account writes",async()=>{
 const env={DB};const a={id:"A"},b={id:"B"};assert.equal((await handlePlan(put("A",0),env,a)).status,200);
 assert.equal((await handlePlan(put("A",0),env,a)).status,409);
 assert.equal((await handlePlan(put("A",1),env,b)).status,400);
 assert.equal((await handlePlan(put("B",0,"https://other.example"),env,b)).status,403);
 assert.equal((await handlePlan(new Request("https://gabi.example/api/plan"),env,b)).status,200);
 assert.equal((await (await handlePlan(new Request("https://gabi.example/api/plan"),env,b)).json()).plan,null);
 assert.deepEqual((await (await handlePlan(new Request("https://gabi.example/api/plan"),env,a)).json()).plan,data);
 assert.equal((await handlePlan(put("A",1),env,a)).status,200);
});
