'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Card,CardHeader,CardTitle,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
export function GoogleCalendarSettings(){
 const [email,setEmail]=useState('');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 async function request(method:string){const {data:{session}}=await supabase.auth.getSession();const r=await fetch('/api/google-calendar',{method,headers:{Authorization:'Bearer '+session?.access_token},cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error);return data;}
 useEffect(()=>{request('GET').then(data=>{setEmail(data.connection?.email||'');if(!data.configured)setMessage('Google OAuth environment variables are not configured.');const status=new URLSearchParams(window.location.search).get('google');if(status)setMessage(status==='connected'?'Google Calendar connected.':'Authorization failed. Check OAuth settings and permissions.');}).catch(e=>setMessage(e.message));},[]);
 return <Card><CardHeader><CardTitle>Shared Google Calendar &amp; Meet</CardTitle><p className="text-sm text-muted-foreground">One Google account creates meetings for every website. Each website’s receiving email and the visitor are invited.</p></CardHeader><CardContent className="space-y-3"><p className="text-sm">{email?'Connected account: '+email:'No Google account connected.'}</p><Button disabled={busy} onClick={async()=>{
  if(email&&!window.confirm('Switch the shared Google account? New bookings will use the new account. Existing events stay in the previous calendar.'))return;
  setBusy(true);setMessage('');try{const data=await request('POST');window.location.assign(data.url);}catch(e){setMessage(e instanceof Error?e.message:'Unable to connect.');setBusy(false);}
 }}>{busy?'Connecting...':email?'Reconnect / change Google account':'Connect Google Calendar'}</Button>{message&&<p role="status" className="text-sm">{message}</p>}</CardContent></Card>;
}
