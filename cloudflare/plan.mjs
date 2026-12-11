const MAX = 262144;
export function json(body,status=200) {
  return Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
export function validPlan(x) {
  if(!x || typeof x!=="object" || Array.isArray(x)) return false;
  for(const k of ["events","tasks","shopping","absences"]) {
    if(!Array.isArray(x[k]) || x[k].length>1500) return false;
    for(const row of x[k]) if(!row || typeof row!=="object" || Array.isArray(row) || typeof row.id!=="string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(row.id)) return false;
  }
  return true;
}
export async function handlePlan(req,env,user) {
  if(!user) return json({error:"Přihlášení je nutné."},401);
  if(!env.DB) return json({error:"Databáze není dostupná."},503);
  if(req.method==="GET") {
    try {
      const row=await env.DB.prepare("SELECT data, revision, updated_at FROM plans WHERE user_id=?").bind(user.id).first();
      return json({account:user.id,revision:row?.revision??0,updatedAt:row?.updated_at??null,plan:row?JSON.parse(row.data):null});
    } catch { return json({error:"Plán se nepodařilo načíst."},503); }
  }
  if(req.method!=="PUT") return json({error:"Nepodporovaná metoda."},405);
  if(req.headers.get("origin")!==new URL(req.url).origin) return json({error:"Neplatný původ požadavku."},403);
  if(!req.headers.get("content-type")?.startsWith("application/json")) return json({error:"Neplatný formát."},415);
  if(Number(req.headers.get("content-length")||0)>MAX) return json({error:"Plán je příliš velký."},413);
  try {
    const raw=await req.text();
    if(new TextEncoder().encode(raw).length>MAX) return json({error:"Plán je příliš velký."},413);
    let x;try{x=JSON.parse(raw)}catch{return json({error:"Neplatný JSON."},400)}
    if(!x || x.account!==user.id || !validPlan(x.plan) || !Number.isSafeInteger(x.revision) || x.revision<0 || x.revision>=Number.MAX_SAFE_INTEGER) return json({error:"Neplatná data nebo účet."},400);
    const data=JSON.stringify(x.plan),time=new Date().toISOString(),revision=x.revision+1;
    const result=x.revision===0
      ?await env.DB.prepare("INSERT INTO plans (user_id,data,revision,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO NOTHING").bind(user.id,data,revision,time).run()
      :await env.DB.prepare("UPDATE plans SET data=?,revision=?,updated_at=? WHERE user_id=? AND revision=?").bind(data,revision,time,user.id,x.revision).run();
    if(result.meta.changes!==1)return json({error:"Plán byl mezitím upraven na jiném zařízení."},409);
    return json({revision,updatedAt:time,account:user.id});
  }catch{return json({error:"Uložení se nepodařilo. Změny zůstávají v zařízení."},503)}
}
