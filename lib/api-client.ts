'use client';
import {supabase} from './supabase';
/** Calls a CRM API route with the signed-in user's token. Throws the server's message on failure. */
export async function api<T=any>(path:string,init:{method?:string;body?:unknown}={}):Promise<T>{
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)throw new Error('Your session expired. Sign in again.');
 const res=await fetch(path,{method:init.method||'GET',headers:{Authorization:'Bearer '+session.access_token,...(init.body!==undefined?{'Content-Type':'application/json'}:{})},body:init.body!==undefined?JSON.stringify(init.body):undefined,cache:'no-store'});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(typeof data?.error==='string'?data.error:'Something went wrong. Please try again.');
 return data as T;
}
