import {hasVerifiedMfa} from '@/lib/mfa-security';
import {NextResponse} from 'next/server';
import {serverSupabase} from '@/lib/server-supabase';
import {readJson,rateLimit} from '@/lib/api-security';
import {randomUUID} from 'crypto';
export async function PATCH(req:Request){
 const db=serverSupabase();if(!db)return NextResponse.json({error:'Profile service unavailable.'},{status:503});
 const token=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];if(!token)return NextResponse.json({error:'Sign in required.'},{status:401});
 const {data:{user},error:authError}=await db.auth.getUser(token);if(authError||!user)return NextResponse.json({error:'Sign in required.'},{status:401});
 if(!hasVerifiedMfa(token))return NextResponse.json({error:'Complete two-factor authentication first'},{status:403});
 const limited=await rateLimit(db,'profile:'+user.id,10);if(limited)return limited;
 let uploaded:string|undefined;
 try{
 const body=await readJson(req,190000);
 if(typeof body.fullName!=='string'||!body.fullName.trim()||body.fullName.length>100||typeof body.designation!=='string'||body.designation.length>100||typeof body.avatar!=='string')return NextResponse.json({error:'Check your name, designation and photo.'},{status:400});
 let avatar=body.avatar;
 const oldAvatar=typeof user.user_metadata?.crm_avatar==='string'?user.user_metadata.crm_avatar:'';
 if(avatar.startsWith('data:')){
 if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(avatar)||avatar.length>180000)return NextResponse.json({error:'Choose a valid JPG profile photo.'},{status:400});
 const bytes=Buffer.from(avatar.slice(avatar.indexOf(',')+1),'base64');
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return NextResponse.json({error:'Invalid profile photo.'},{status:400});
 const bucket='crm-avatars';const existing=await db.storage.getBucket(bucket);
 if(existing.error){const created=await db.storage.createBucket(bucket,{public:true,fileSizeLimit:150000,allowedMimeTypes:['image/jpeg']});if(created.error){const retry=await db.storage.getBucket(bucket);if(retry.error)throw new Error('Photo storage unavailable.');}}
 uploaded=user.id+'/'+randomUUID()+'.jpg';
 const result=await db.storage.from(bucket).upload(uploaded,bytes,{contentType:'image/jpeg',upsert:false,cacheControl:'3600'});if(result.error)throw new Error('Photo upload failed.');
 avatar=db.storage.from(bucket).getPublicUrl(uploaded).data.publicUrl;
 }else if(avatar&&avatar!==oldAvatar)return NextResponse.json({error:'Upload a photo using the profile settings.'},{status:400});
 const saved=await db.auth.admin.updateUserById(user.id,{user_metadata:{...user.user_metadata,full_name:body.fullName.trim(),designation:body.designation.trim(),crm_avatar:avatar}});
 if(saved.error)throw new Error('Unable to save profile.');
 const profile=await db.from('profiles').update({full_name:body.fullName.trim()}).eq('id',user.id);if(profile.error)return NextResponse.json({success:true,warning:'Profile saved. Directory name could not be synced.'},{headers:{'Cache-Control':'no-store'}});
 if(oldAvatar&&oldAvatar!==avatar){const prefix=db.storage.from('crm-avatars').getPublicUrl(user.id+'/').data.publicUrl;if(oldAvatar.startsWith(prefix)){const key=user.id+'/'+oldAvatar.slice(prefix.length);if(/^[0-9a-f-]+\/[0-9a-f-]+\.jpg$/i.test(key))await db.storage.from('crm-avatars').remove([key]);}}
 return NextResponse.json({success:true},{headers:{'Cache-Control':'no-store'}});
 }catch{if(uploaded)await db.storage.from('crm-avatars').remove([uploaded]);return NextResponse.json({error:'Unable to save profile. Please try again.'},{status:400});}
}
