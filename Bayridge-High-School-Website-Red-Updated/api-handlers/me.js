import {json,method,currentUser} from '../lib/server.js';
export default async function handler(req,res){
  if(!method(req,res,['GET'])) return;
  try {
    const ctx=await currentUser(req);
    if(!ctx) return json(res,401,{error:'Sign in required.'});
    return json(res,200,{profile:ctx.profile,permissions:ctx.permissions,isOwner:ctx.profile.role==='owner'&&ctx.profile.school_email?.toLowerCase()==='jake.monroe@bayridgehigh.com'});
  } catch(error) {
    // Log only the database error details; never log request headers or tokens.
    console.error('[Bayridge API] /api/me failed', {status:error?.status||null,code:error?.code||null,message:error?.message||'Unknown error'});
    return json(res,500,{error:'Could not load account.'});
  }
}
