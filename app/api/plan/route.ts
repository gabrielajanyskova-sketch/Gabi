import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
export const dynamic="force-dynamic";
const headers = {"Cache-Control":"private, no-store","Content-Type":"application/json"};
function reply(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers})}
const MAX=262144;
function valid(x:unknown):x is Record<string,unknown>{
 if(!x||typeof x!=="object"||Array.isArray(x))return false;
 const o=x as Record<string,unknown>;
 for(const k of ["events","tasks","shopping","absences"]){if(!Array.isArray(o[k])||(o[k] as unknown[]).length>1500)return false;
 for(const item of o[k] as unknown[]){if(!item||typeof item!=="object"||Array.isArray(item))return false;const row=item as Record<string,unknown>;if(typeof row.id!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(row.id))return false}}
 return true;
}
export async function GET(){
 const user=await getChatGPTUser();
 if(!user)return reply({error:"Přihlášení je nutné."},401);
 if(!env.DB)return reply({error:"Databáze není dostupná."},503);
 try{
 const row=await env.DB.prepare("SELECT data, revision, updated_at FROM plans WHERE user_id=?").bind(user.userId).first<{data:string,revision:number,updated_at:string}>();
 return reply({account:user.userId,revision:row?.revision??0,updatedAt:row?.updated_at??null,plan:row?JSON.parse(row.data):null});
 }catch{return reply({error:"Plán se nepodařilo načíst."},503)}
}
export async function PUT(req:Request){
 const user=await getChatGPTUser();if(!user)return reply({error:"Přihlášení je nutné."},401);
 if(req.headers.get("origin")!==new URL(req.url).origin)return reply({error:"Neplatný původ požadavku."},403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Neplatný formát."},415);
 if(!env.DB)return reply({error:"Databáze není dostupná."},503);
 if(Number(req.headers.get("content-length")||0)>MAX)return reply({error:"Plán je příliš velký."},413);
 try{
 const raw=await req.text();if(new TextEncoder().encode(raw).length>MAX)return reply({error:"Plán je příliš velký."},413);
 const x=JSON.parse(raw);if(!x||x.account!==user.userId||!valid(x.plan)||!Number.isSafeInteger(x.revision)||x.revision<0)return reply({error:"Neplatná data nebo účet."},400);
 const data=JSON.stringify(x.plan);const time=new Date().toISOString(), revision=x.revision+1;
 const result=x.revision===0
  ?await env.DB.prepare("INSERT INTO plans (user_id,data,revision,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO NOTHING").bind(user.userId,data,revision,time).run()
  :await env.DB.prepare("UPDATE plans SET data=?,revision=?,updated_at=? WHERE user_id=? AND revision=?").bind(data,revision,time,user.userId,x.revision).run();
 if(result.meta.changes!==1)return reply({error:"Plán byl mezitím upraven na jiném zařízení."},409);
 return reply({revision,updatedAt:time,account:user.userId});
 }catch{return reply({error:"Uložení se nepodařilo. Změny zůstávají v zařízení."},503)}
}
