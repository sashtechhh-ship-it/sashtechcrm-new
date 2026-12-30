import {requireAdmin,rateLimit} from '@/lib/api-security';
import {NextResponse} from 'next/server';
export const dynamic='force-dynamic';
export async function GET(req){
 const a=await requireAdmin(req);if(a.error)return a.error;
 const limited=await rateLimit(a.db,'leadconnector:'+a.user.id,10);if(limited)return limited;
 if(!process.env.LEADCONNECTOR_API_KEY||!process.env.LOCATION_ID)return NextResponse.json({error:'Integration unavailable'},{status:503});
 try{
 const r=await fetch('https://services.leadconnectorhq.com/forms/submissions?'+new URLSearchParams({locationId:process.env.LOCATION_ID,limit:'100'}),{headers:{Authorization:'Bearer '+process.env.LEADCONNECTOR_API_KEY,Version:'2021-07-28'},cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error('Upstream error');
 return NextResponse.json(await r.json());
 }catch{return NextResponse.json({error:'Unable to load form submissions'},{status:502});}
}
