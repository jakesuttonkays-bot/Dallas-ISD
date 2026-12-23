import {db,json,method,currentUser,isOwner,clean} from '../lib/server.js';
const staffCanRead=ctx=>isOwner(ctx)||ctx.permissions?.some(p=>['view_sis_all','manage_sis','sis_gradebook_write','sis_attendance_write','sis_discipline_manage','sis_settings_manage','sis_support_manage','sis_accounting_manage','manage_calendar'].includes(p));
const writePermission={enrollment:['manage_sis','sis_settings_manage'],assignment:['manage_sis','sis_gradebook_write'],grade:['manage_sis','sis_gradebook_write'],attendance:['manage_sis','sis_attendance_write'],discipline:['manage_sis','sis_discipline_manage'],calendar:['manage_calendar','manage_sis','sis_settings_manage'],notice:['manage_sis','sis_settings_manage'],support:['manage_sis','sis_support_manage']};
const hasAny=(ctx,perms)=>isOwner(ctx)||perms.some(p=>ctx.permissions?.includes(p));
const studentScoped=['sis_enrollments','sis_assignments','sis_grades','sis_attendance','sis_discipline','sis_fees'];
async function studentNames(rows){const ids=[...new Set((rows||[]).map(x=>x.student_profile_id).filter(Boolean))];if(!ids.length)return rows||[];const profiles=await db('profiles',{query:`select=id,display_name,school_email&id=in.(${ids.map(encodeURIComponent).join(',')})`});const map=new Map(profiles.map(p=>[p.id,p.display_name||p.school_email]));return rows.map(x=>({...x,student_name:map.get(x.student_profile_id)||'Student'}));}
export default async function handler(req,res){
 if(!method(req,res,['GET','POST','PATCH','DELETE']))return;
 try{
  const ctx=await currentUser(req);if(!ctx)return json(res,401,{error:'Sign in with an active Quvan High School account.'});
  const student=ctx.profile.account_type==='student';
  if(req.method==='GET'){
   if(!student&&!staffCanRead(ctx))return json(res,403,{error:'Your account does not have SIS viewing permissions.'});
   const uid=ctx.user.id,scope=student?`student_profile_id=eq.${encodeURIComponent(uid)}`:'';
   const [classes,assignments,grades,attendance,notices]=await Promise.all([
    db('sis_enrollments',{query:`select=id,student_profile_id,course_name,teacher_name,period,room,term&${scope||'id=not.is.null'}&order=period.asc`}),
    db('sis_assignments',{query:`select=id,student_profile_id,course_name,title,description,due_at,status&${scope||'id=not.is.null'}&order=due_at.asc`}),
    db('sis_grades',{query:`select=id,student_profile_id,course_name,assignment_title,score,possible,letter_grade,updated_at&${scope||'id=not.is.null'}&order=updated_at.desc`}),
    db('sis_attendance',{query:`select=id,student_profile_id,school_date,status,course_name,notes&${scope||'id=not.is.null'}&order=school_date.desc`}),
    db('sis_notices',{query:'select=id,title,body,is_published,published_at&is_published=eq.true&order=published_at.desc'})
   ]);
   if(student){const [discipline,calendar,fees,support]=await Promise.all([db('sis_discipline',{query:`select=id,incident_date,incident_type,status,notes&student_profile_id=eq.${encodeURIComponent(uid)}&order=incident_date.desc`}),db('sis_calendar_events',{query:'select=id,title,event_date,category,details&order=event_date.asc'}),db('sis_fees',{query:`select=id,description,amount,status,due_date&student_profile_id=eq.${encodeURIComponent(uid)}&order=due_date.asc`}),db('sis_support_requests',{query:`select=id,subject,body,status,created_at&profile_id=eq.${encodeURIComponent(uid)}&order=created_at.desc`})]);return json(res,200,{profile:ctx.profile,classes,assignments,grades,attendance,notices,discipline,calendar,fees,support,source:'Quvan High School website SIS records.'});}
   const [students,staff,discipline,calendar,fees,allNotices,support,accounts]=await Promise.all([
    db('profiles',{query:'select=id,display_name,school_email,account_status,account_type,role,grade_level&account_type=eq.student&order=display_name.asc'}),
    db('profiles',{query:'select=id,display_name,school_email,account_status,account_type,role&account_type=eq.staff&order=display_name.asc'}),
    db('sis_discipline',{query:'select=id,student_profile_id,incident_date,incident_type,status,notes&order=incident_date.desc'}),
    db('sis_calendar_events',{query:'select=id,title,event_date,category,details&order=event_date.asc'}),
    db('sis_fees',{query:'select=id,student_profile_id,description,amount,status,due_date&order=due_date.asc'}),
    db('sis_notices',{query:'select=id,title,body,is_published,published_at&order=created_at.desc'}),
    db('sis_support_requests',{query:`select=id,profile_id,subject,body,status,created_at&${isOwner(ctx)||ctx.permissions.includes('sis_support_manage')?'id=not.is.null':`profile_id=eq.${encodeURIComponent(uid)}`}&order=created_at.desc`}),
    isOwner(ctx)?db('profiles',{query:'select=id,display_name,school_email,account_status,account_type,role&order=created_at.desc'}):Promise.resolve([])
   ]);
   const [namedClasses,namedAssignments,namedGrades,namedAttendance,namedDiscipline,namedFees]=await Promise.all([studentNames(classes),studentNames(assignments),studentNames(grades),studentNames(attendance),studentNames(discipline),studentNames(fees)]);
   const staffIds=staff.map(x=>x.id);const details=staffIds.length?await db('staff_details',{query:`select=profile_id,position,department&profile_id=in.(${staffIds.map(encodeURIComponent).join(',')})`}):[];const detailMap=new Map(details.map(x=>[x.profile_id,x]));
   return json(res,200,{profile:ctx.profile,role:ctx.profile.role,permissions:ctx.permissions,classes,assignments,grades,attendance,notices,students,staff:staff.map(s=>({...s,...detailMap.get(s.id)})),allClasses:namedClasses,allAssignments:namedAssignments,allGrades:namedGrades,allAttendance:namedAttendance,discipline:namedDiscipline,calendar,fees:namedFees,allNotices,support,accounts,source:'Quvan High School website SIS database.'});
  }
  if(req.method==='PATCH'||req.method==='DELETE'){
   const b=req.body||{},id=clean(b.id,64);
   if(b.action!=='calendar'||!hasAny(ctx,['manage_calendar','manage_sis','sis_settings_manage']))return json(res,403,{error:'You do not have permission to manage calendar events.'});
   if(!/^[0-9a-f-]{36}$/i.test(id))return json(res,400,{error:'Choose a valid calendar event.'});
   const exists=await db('sis_calendar_events',{query:`select=id&id=eq.${encodeURIComponent(id)}&limit=1`});
   if(!exists.length)return json(res,404,{error:'Calendar event not found.'});
   if(req.method==='DELETE'){
    await db('sis_calendar_events',{method:'DELETE',query:`id=eq.${encodeURIComponent(id)}`});
    await db('audit_logs',{method:'POST',body:{actor_id:ctx.user.id,action:'sis_calendar_deleted',details:{id}}});
    return json(res,200,{ok:true,message:'Calendar event deleted.'});
   }
   const title=clean(b.title,180),eventDate=clean(b.event_date,10);
   if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(eventDate))return json(res,400,{error:'Enter a valid event title and date.'});
   await db('sis_calendar_events',{method:'PATCH',query:`id=eq.${encodeURIComponent(id)}`,body:{title,event_date:eventDate,category:clean(b.category,80)||'School event',details:clean(b.details,3000)}});
   await db('audit_logs',{method:'POST',body:{actor_id:ctx.user.id,action:'sis_calendar_updated',details:{id}}});
   return json(res,200,{ok:true,message:'Calendar event updated.'});
  }
  const b=req.body||{},action=clean(b.action,40),perms=writePermission[action];if(!perms)return json(res,400,{error:'Unknown SIS action.'});
  if(action==='support'){await db('sis_support_requests',{method:'POST',body:{profile_id:ctx.user.id,subject:clean(b.subject,180),body:clean(b.body,5000),status:'Open'}});return json(res,201,{ok:true});}
  if(student||!hasAny(ctx,perms))return json(res,403,{error:'You do not have permission to make this SIS change.'});
  const sid=clean(b.student_profile_id,64);if(['enrollment','assignment','grade','attendance','discipline'].includes(action)){if(!/^[0-9a-f-]{36}$/i.test(sid))return json(res,400,{error:'Choose a valid student.'});const found=await db('profiles',{query:`select=id&id=eq.${encodeURIComponent(sid)}&account_type=eq.student&account_status=eq.active&limit=1`});if(!found.length)return json(res,400,{error:'The selected student is not an active Quvan High School student.'});}
  let table,record;
  if(action==='enrollment'){table='sis_enrollments';record={student_profile_id:sid,course_name:clean(b.course_name,160),teacher_name:clean(b.teacher_name,160),period:clean(b.period,30),room:clean(b.room,60),term:clean(b.term,60)};}
  if(action==='assignment'){table='sis_assignments';record={student_profile_id:sid,course_name:clean(b.course_name,160),title:clean(b.title,180),description:clean(b.description,5000),due_at:b.due_at||null,status:'assigned'};}
  if(action==='grade'){table='sis_grades';const score=Number(b.score),possible=Number(b.possible);if(!Number.isFinite(score)||!Number.isFinite(possible)||score<0||possible<=0||score>possible)return json(res,400,{error:'Enter a valid score and possible points.'});const pct=score/possible*100;record={student_profile_id:sid,course_name:clean(b.course_name,160),assignment_title:clean(b.assignment_title,180),score,possible,letter_grade:pct>=90?'A':pct>=80?'B':pct>=70?'C':pct>=60?'D':'F'};table='sis_grades';}
  if(action==='attendance'){table='sis_attendance';if(!['Present','Absent','Tardy','Excused'].includes(b.status))return json(res,400,{error:'Choose a valid attendance status.'});record={student_profile_id:sid,school_date:b.school_date,status:b.status,course_name:clean(b.course_name,160),notes:clean(b.notes,2000)};}
  if(action==='discipline'){table='sis_discipline';record={student_profile_id:sid,incident_date:b.incident_date,incident_type:clean(b.incident_type,160),status:clean(b.status,60)||'Open',notes:clean(b.notes,5000),created_by:ctx.user.id};}
  if(action==='calendar'){table='sis_calendar_events';record={title:clean(b.title,180),event_date:b.event_date,category:clean(b.category,80),details:clean(b.details,3000),created_by:ctx.user.id};}
  if(action==='notice'){table='sis_notices';record={title:clean(b.title,180),body:clean(b.body,5000),is_published:Boolean(b.is_published),published_at:b.is_published?new Date().toISOString():null};}
  if(action==='support'){table='sis_support_requests';record={profile_id:ctx.user.id,subject:clean(b.subject,180),body:clean(b.body,5000),status:'Open'};}
  if(!record||Object.values(record).some(v=>v===undefined))return json(res,400,{error:'Some required information is missing.'});
  await db(table,{method:'POST',body:record});await db('audit_logs',{method:'POST',body:{actor_id:ctx.user.id,action:`sis_${action}_created`,details:{table}}});return json(res,201,{ok:true,message:'SIS record saved.'});
 }catch(e){console.error('[Quvan High School SIS]',{status:e.status||null,code:e.code||null,message:e.message||'unknown'});return json(res,500,{error:e.message||'SIS request failed.'});}
}
