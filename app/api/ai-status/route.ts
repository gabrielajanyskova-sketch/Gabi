import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
export const dynamic="force-dynamic";
export async function GET(){
 const user=await getChatGPTUser();
 return Response.json({available:!!user&&typeof env.OPENAI_API_KEY==="string"&&!!env.OPENAI_API_KEY},{headers:{"Cache-Control":"private, no-store"}});
}
