import { authenticate } from "./identity.mjs";
import { handlePlan, json } from "./plan.mjs";
import { analyze } from "./ai.mjs";
import { handleInbox, receiveEmail, cleanupInbox } from "./inbox.mjs";
export default {
  async email(message,env){await receiveEmail(message,env)},
  async scheduled(controller,env,ctx){ctx.waitUntil(cleanupInbox(env))},
  async fetch(req,env) {
    const url=new URL(req.url), user=await authenticate(req,env);
    if (!user) return json({error:"GABI je v soukromé betě. Přihlášení přes Cloudflare Access je nutné."},401);
    if(url.pathname==="/api/inbox") return handleInbox(req,env,user);
    if(url.pathname==="/api/plan") return handlePlan(req,env,user);
    if(url.pathname==="/api/ai-status" && req.method==="GET") return json({available:!!env.OPENAI_API_KEY && !!env.DB});
    if(url.pathname==="/api/analyze" && req.method==="POST") return analyze(req,env,user);
    if(url.pathname==="/api/session" && req.method==="GET") return json({account:user.id});
    if(url.pathname.startsWith("/api/")) return json({error:"Neznámé API."},404);
    if(req.method!=="GET" && req.method!=="HEAD") return json({error:"Nepodporovaná metoda."},405);
    if(url.pathname==="/") return Response.redirect(new URL("/planner.html",url),302);
    const asset=await env.ASSETS.fetch(req);
    if(url.pathname==="/planner.html" && asset.ok && req.method==="GET"){
      // Partition localStorage by verified account, never the displayed email.
      const html=(await asset.text()).replace("<head>",'<head><meta name="gabi-account" content="'+user.id+'">');
      const headers=new Headers(asset.headers);headers.set("Cache-Control","private, no-store");headers.delete("content-length");headers.delete("etag");headers.delete("content-encoding");
      return new Response(html,{status:asset.status,headers});
    }
    return asset;
  }
};
