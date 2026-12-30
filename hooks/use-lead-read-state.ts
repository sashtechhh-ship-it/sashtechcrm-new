'use client';
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
export function useLeadReadState(ids:string[]){
 const {user}=useAuth();
 const userId=user?.id;
 const scope=useRef(userId);scope.current=userId;
 const [state,setState]=useState<{userId?:string;read:Set<string>;ready:boolean}>({read:new Set(),ready:false});
 const [error,setError]=useState('');
 const pending=useRef(new Set<string>());
 const key=ids.join(',');
 useEffect(()=>{
  let active=true;
  setError('');
  if(!userId){setState({read:new Set(),ready:false});return;}
  setState(current=>current.userId===userId?current:{userId,read:new Set(),ready:false});
  (async()=>{
   try{
    const found:string[]=[];
    for(let offset=0;offset<ids.length;offset+=100){
     const {data,error}=await supabase.from('lead_read_receipts').select('lead_id').eq('user_id',userId).in('lead_id',ids.slice(offset,offset+100));
     if(error)throw error;
     found.push(...(data||[]).map(row=>row.lead_id));
    }
    if(active)setState(current=>({userId,ready:true,read:new Set([...(current.userId===userId?Array.from(current.read):[]),...found])}));
   }catch{if(active){setError('Unread tracking unavailable. Run the lead read-receipts migration.');setState(current=>({...current,ready:false}));}}
  })();
  return()=>{active=false;};
 },[userId,key]);
 const isUnread=(id:string)=>state.userId===userId&&state.ready&&!state.read.has(id);
 async function markRead(id:string){
  if(!userId||state.userId===userId&&state.read.has(id))return;
  const requestKey=userId+':'+id;
  if(pending.current.has(requestKey))return;
  pending.current.add(requestKey);
  setError('');
  setState(current=>({userId,ready:current.ready,read:new Set([...(current.userId===userId?Array.from(current.read):[]),id])}));
  let failed=false;
  try{const result=await supabase.from('lead_read_receipts').upsert({user_id:userId,lead_id:id},{onConflict:'user_id,lead_id',ignoreDuplicates:true});failed=!!result.error;}catch{failed=true;}finally{pending.current.delete(requestKey);}
  if(failed&&scope.current===userId){
   setState(current=>{const read=new Set(current.read);read.delete(id);return {...current,read};});
   setError('Could not mark this lead as read. Reopen its details to retry.');
  }
 }
 return {isUnread,markRead,error};
}
