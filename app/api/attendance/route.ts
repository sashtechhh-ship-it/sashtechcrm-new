import {NextRequest,NextResponse} from 'next/server';
import {can} from '@/lib/permissions';
import {readJson,requirePermission} from '@/lib/api-security';

export const dynamic='force-dynamic';

const migrationMessage='Run supabase/migrations/20261230_attendance_clock.sql in the Supabase SQL Editor.';
const migrationError=(error:{code?:string;message?:string})=>
 error.code==='42P01'||error.code==='PGRST202'||error.code==='PGRST205'||/crm_attendance|crm_clock_(in|out)/i.test(error.message||'');

export async function GET(req:NextRequest){
 const a=await requirePermission(req,'attendance','view');if(a.error)return a.error;
 const manage=can(a.profile,'attendance','manage');
 const fromValue=req.nextUrl.searchParams.get('from'),toValue=req.nextUrl.searchParams.get('to'),all=req.nextUrl.searchParams.get('all')==='1';
 if((fromValue||toValue)&&(!fromValue||!toValue||all))
  return NextResponse.json({error:'Choose a valid date range.'},{status:400});
 let from='',to='';
 if(fromValue&&toValue){
  const start=Date.parse(fromValue),end=Date.parse(toValue);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)
   return NextResponse.json({error:'Choose a valid date range.'},{status:400});
  from=new Date(start).toISOString();to=new Date(end).toISOString();
 }
 const pageSize=1000,maxRows=from||all?10000:500,entries:Record<string,unknown>[]=[];
 const since=new Date(Date.now()-30*24*60*60*1000).toISOString();
 for(let offset=0;offset<maxRows;offset+=pageSize){
  const size=Math.min(pageSize,maxRows-offset);
  let query=a.db!.from('crm_attendance').select('id,user_id,user_name,user_email,clock_in_at,clock_out_at');
  if(from&&to)query=query.lt('clock_in_at',to).or(`clock_out_at.is.null,clock_out_at.gt.${from}`);
  else if(!all)query=query.or(`clock_in_at.gte.${since},clock_out_at.is.null`);
  if(!manage)query=query.eq('user_id',a.user!.id);
  const {data,error}=await query.order('clock_in_at',{ascending:false}).order('id').range(offset,offset+size-1);
  if(error)return NextResponse.json({error:migrationError(error)?migrationMessage:'Unable to load attendance.'},{status:503});
  entries.push(...(data||[]));
  if(!data||data.length<size)break;
 }
 return NextResponse.json({entries,canManage:manage,truncated:entries.length===maxRows});
}

export async function POST(req:NextRequest){
 const a=await requirePermission(req,'attendance','view');if(a.error)return a.error;
 let body:Record<string,unknown>;
 try{body=await readJson(req,1024);}catch{return NextResponse.json({error:'Invalid request.'},{status:400});}
 if(body.action!=='clock_in'&&body.action!=='clock_out')
  return NextResponse.json({error:'Choose clock in or clock out.'},{status:400});
 const {data,error}=await a.db!.rpc(body.action==='clock_in'?'crm_clock_in':'crm_clock_out',{p_user_id:a.user!.id});
 if(error){
  if(migrationError(error))return NextResponse.json({error:migrationMessage},{status:503});
  if(error.code==='23505')return NextResponse.json({error:'You are already clocked in.'},{status:409});
  if(error.code==='P0001'&&error.message==='No active clock-in found.')
   return NextResponse.json({error:'You are not clocked in.'},{status:409});
  if(error.code==='42501')return NextResponse.json({error:'Attendance access required.'},{status:403});
  return NextResponse.json({error:'Unable to update your attendance.'},{status:503});
 }
 return NextResponse.json({entry:data});
}
