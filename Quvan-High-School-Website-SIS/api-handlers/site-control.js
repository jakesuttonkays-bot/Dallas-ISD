import {db,json,method,requireUser,isOwner,clean} from '../lib/server.js';
export default async function handler(req,res){
 if(!method(req,res,['GET','POST']))return;
 try{
  if(req.method==='GET'){const rows=await db('site_control',{query:'select=scope,message,updated_at&id=eq.true&limit=1'});const row=rows?.[0]||{scope:'open',message:''};return json(res,200,{scope:row.scope,message:row.message||'',updated_at:row.updated_at||null});}
  const ctx=await requireUser(req,res);if(!ctx)return;
  if(!isOwner(ctx))return json(res,403,{error:'Only the permanent Owner can control website availability.'});
  const scope=['open','website','sis','both'].includes(req.body?.scope)?req.body.scope:'open';
  const message=clean(req.body?.message,500)||'Quvan High School is temporarily unavailable while we complete scheduled maintenance. Please check back soon.';
  const rows=await db('site_control',{method:'PATCH',query:'id=eq.true',body:{scope,message,updated_at:new Date().toISOString()}});
  if(!rows?.length)await db('site_control',{method:'POST',body:{id:true,scope,message}});
  await db('audit_logs',{method:'POST',body:{actor_id:ctx.user.id,action:'site_availability_changed',details:{scope}}});
  return json(res,200,{ok:true,scope,message});
 }catch(e){return json(res,500,{error:e.message||'Could not update website availability.'});}
}