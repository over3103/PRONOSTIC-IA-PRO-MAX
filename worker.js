const API = "https://v3.football.api-sports.io";
const TTL = { fixtures: 900, live: 60, predictions: 1800, standings: 21600, status: 300 };
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"Content-Type"}})}
export default {
 async fetch(request, env, ctx) {
  const url=new URL(request.url);
  if(request.method==="OPTIONS") return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"Content-Type"}});
  if(request.method!=="GET") return json({error:"Méthode non autorisée"},405);
  if(url.pathname==="/api/status") return json({ok:true,api:"API-Football",cache:"enabled"});
  if(!url.pathname.startsWith("/api/")) return json({error:"Route inconnue"},404);
  if(!env.API_FOOTBALL_KEY) return json({error:"Clé API absente. Ajoutez API_FOOTBALL_KEY dans les secrets du Worker."},503);
  let endpoint,ttl;
  if(url.pathname==="/api/fixtures"){
   const date=url.searchParams.get("date"); if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return json({error:"Date invalide. Format attendu : AAAA-MM-JJ."},400);
   endpoint="/fixtures?date="+encodeURIComponent(date)+"&timezone=Africa%2FAbidjan";ttl=TTL.fixtures;
  } else if(url.pathname==="/api/live"){endpoint="/fixtures?live=all";ttl=TTL.live;}
  else if(url.pathname==="/api/predictions"){
   const id=url.searchParams.get("fixture");if(!id||!/^\d+$/.test(id))return json({error:"Identifiant de match invalide."},400);
   endpoint="/predictions?fixture="+id;ttl=TTL.predictions;
  } else if(url.pathname==="/api/standings"){
   const league=url.searchParams.get("league"),season=url.searchParams.get("season");
   if(!league||!/^\d+$/.test(league)||!season||!/^\d{4}$/.test(season))return json({error:"Paramètres league et season obligatoires."},400);
   endpoint="/standings?league="+league+"&season="+season;ttl=TTL.standings;
  } else return json({error:"Route API inconnue."},404);
  const cache= caches.default;
  const cacheKey=new Request(new URL(url.pathname+url.search, url.origin).toString(),{method:"GET"});
  let response=await cache.match(cacheKey);
  if(response){const body=await response.json();return json({...body,cached:true});}
  try{
   const upstream=await fetch(API+endpoint,{headers:{"x-apisports-key":env.API_FOOTBALL_KEY}});
   const body=await upstream.json();
   if(!upstream.ok || (body.errors && Object.keys(body.errors).length))return json({error:"Erreur du fournisseur API-Football",details:body.errors||body.message||upstream.status},upstream.status||502);
   const payload={response:body.response||[],results:body.results??null,errors:body.errors||{},cached:false,updated_at:new Date().toISOString()};
   const cacheResponse=new Response(JSON.stringify(payload),{headers:{"content-type":"application/json","cache-control":`public, max-age=${ttl}`}});
   ctx.waitUntil(cache.put(cacheKey,cacheResponse.clone()));
   return json(payload);
  }catch(e){return json({error:"Impossible de joindre API-Football.",details:String(e)},502);}
 }
};