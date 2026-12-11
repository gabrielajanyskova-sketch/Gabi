// Cloudflare Access assertion verification. Never trust client-supplied identity headers.
const keyCache = new Map();
const utf8 = new TextEncoder();
function decode(s) {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error("Invalid JWT segment");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));
}
function jsonPart(s) { return JSON.parse(new TextDecoder().decode(decode(s))); }
async function getKey(issuer, kid, now, fetcher) {
  let record = keyCache.get(issuer);
  if (!record || record.expires <= now || (!record.keys.some(k => k.kid === kid) && record.fetched + 60 <= now)) {
    const response = await fetcher(issuer + "/cdn-cgi/access/certs", {headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error("Unable to load Access public keys");
    const data = await response.json();
    if (!Array.isArray(data.keys)) throw new Error("Invalid Access keys");
    record = {keys:data.keys,fetched:now,expires:now + 300};
    keyCache.set(issuer, record);
  }
  const jwk = record.keys.find(k => k.kid === kid && k.kty === "RSA" && (!k.alg || k.alg === "RS256") && (!k.use || k.use === "sig"));
  if (!jwk) throw new Error("Unknown signing key");
  return crypto.subtle.importKey("jwk", jwk, {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"}, false, ["verify"]);
}
export async function authenticate(request, env, {fetcher=fetch, now=Math.floor(Date.now()/1000)}={}) {
  const issuer = env.ACCESS_ISSUER;
  const expected = env.ACCESS_AUD;
  if (typeof issuer !== "string" || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || typeof expected !== "string" || !expected) return null;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || token.length > 16000) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [h,p,s] = parts, header = jsonPart(h), claims = jsonPart(p);
    if (header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length > 250 ||
        claims.iss !== issuer || !(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(expected) ||
        !Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf != null && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
        typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || !claims.email.includes("@") ||
        (claims.type != null && claims.type !== "app")) return null;
    const key = await getKey(issuer, header.kid, now, fetcher);
    if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decode(s), utf8.encode(h+"."+p))) return null;
    // Stable non-email identifier scoped to the configured identity issuer.
    const hash = await crypto.subtle.digest("SHA-256", utf8.encode(issuer+"\0"+claims.sub));
    return {id:Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,"0")).join(""),email:claims.email};
  } catch { return null; }
}
