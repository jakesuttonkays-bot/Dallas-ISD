import {json,method,requireUser,isOwner,clean,db,serviceHeaders} from '../lib/server.js';
export default async function handler(req,res){
 if(!method(req,res,['POST']))return;
 try{
  const ctx=await requireUser(req,res);if(!ctx)return;
  if(!isOwner(ctx))return json(res,403,{error:'Only the permanent Owner can create staff accounts.'});
  const b=req.body||{};
  const name=clean(b.name,120),schoolEmail=clean(b.schoolEmail,180).toLowerCase(),personalEmail=clean(b.personalEmail,180).toLowerCase(),position=clean(b.position,120),department=clean(b.department,120);
  const role=b.role==='school_admin'?'school_admin':'staff';
  if(!name||!position||!schoolEmail.endsWith('@quvan.com')||schoolEmail.endsWith('@stu.quvan.com')||!/^\S+@\S+\.\S+$/.test(personalEmail))return json(res,400,{error:'Enter a staff name, @quvan.com school email, personal email, and position.'});
  const duplicate=await db('profiles',{query:`select=id&or=(school_email.eq.${encodeURIComponent(schoolEmail)},auth_email.eq.${encodeURIComponent(personalEmail)})&limit=1`});
  if(duplicate?.length)return json(res,409,{error:'That school email or personal email is already connected to an account.'});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  if(!base||!process.env.SUPABASE_SECRET_KEY)return json(res,503,{error:'Staff invitations are not configured.'});
  const invite=await fetch(`${base}/auth/v1/invite?redirect_to=${encodeURIComponent((process.env.QUVAN_SITE_URL||'https://quvan-high-school-sis.vercel.app')+'/sis.html?invite=1')}`,{method:'POST',headers:serviceHeaders({'Content-Type':'application/json'}),body:JSON.stringify({email:personalEmail,data:{display_name:name,school_email:schoolEmail,quvan_high_school_invite:true}})});
  const result=await invite.json();
  if(!invite.ok)return json(res,400,{error:result.msg||result.message||'Supabase could not send the invitation. Check Auth email settings.'});
  const uid=result.id||result.user?.id;if(!uid)return json(res,502,{error:'Invitation was created but the account ID was not returned. Check Supabase Auth users before retrying.'});
  await db('profiles',{method:'POST',body:{id:uid,school_email:schoolEmail,auth_email:personalEmail,account_type:'staff',role,account_status:'pending',display_name:name}});
  await db('staff_details',{method:'POST',body:{profile_id:uid,position,department}});
  const perms=Array.isArray(b.permissions)?b.permissions.filter(x=>typeof x==='string').slice(0,30):[];
  if(perms.length)await db('account_permissions',{method:'POST',body:perms.map(permission=>({profile_id:uid,permission,granted_by:ctx.user.id}))});
  await db('audit_logs',{method:'POST',body:{actor_id:ctx.user.id,action:'staff_account_invited',target_profile_id:uid,details:{role,position,department,permissions:perms}}});
  return json(res,201,{ok:true,message:'Staff invitation sent to the personal email. Staff sign in with their Quvan school email after setting a password. The account remains pending until approved.',userId:uid});
 }catch(e){console.error('[Quvan High School API] staff invitation failed',{status:e?.status||null,code:e?.code||null});return json(res,500,{error:'Staff account creation failed. Check the account setup and try again.'});}
}
