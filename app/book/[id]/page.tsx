'use client';
import {validPageUrl} from '@/lib/page-url';
import {useParams} from 'next/navigation';
import { useEffect, useMemo, useState, useRef, type CSSProperties } from 'react';
import { BookingPage, bookingZones, formatSlot } from '@/lib/booking';
import styles from './booking.module.css';
import { Clock, Video, Globe, CalendarDays, ChevronLeft, ChevronRight, ArrowRight, Check, Lock } from 'lucide-react';
export default function Booking() {
 const params=useParams<{id:string}>();
 const sourcePage=useRef<string|null>(null);
 useEffect(()=>{
  const embedded=window.parent!==window;
  sourcePage.current=validPageUrl(embedded?document.referrer:window.location.href);
  const receive=(event:MessageEvent)=>{
   if(!embedded||event.source!==window.parent||event.data?.type!=='crm:source-page')return;
   const url=validPageUrl(event.data.url);
   if(url&&new URL(url).origin===event.origin)sourcePage.current=url;
  };
  window.addEventListener('message',receive);
  if(embedded)window.parent.postMessage({type:'crm:request-source-page'},'*');
  return()=>window.removeEventListener('message',receive);
 },[]);
 const [bookedSlots,setBookedSlots]=useState<string[]>([]);
 const [page,setPage]=useState<BookingPage|null>(null);
 const [zone,setZone]=useState('UTC');
 const [date,setDate]=useState('');
 const [month,setMonth]=useState('');
 const [slot,setSlot]=useState('');
 const [step,setStep]=useState<'time'|'details'|'success'>('time');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [emailSent,setEmailSent]=useState(false);
 useEffect(()=>{fetch('/api/bookings/'+params.id,{cache:'no-store'}).then(async r=>{
  const data=await r.json(); if(!r.ok) throw new Error(data.error);
  setPage(data.page);setBookedSlots(data.bookedSlots||[]);setZone('UTC');
  if(data.page.slots.length)setMonth(new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit'}).format(new Date(data.page.slots[0])).slice(0,7));
 }).catch(e=>setError(e.message));},[params.id]);
 const dates=useMemo(()=>page?Array.from(new Set(page.slots.map(s=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s))))):[],[page,zone]);
 const selectedDate=date;
 const slots=page?.slots.filter(s=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s))===selectedDate)||[];
 const monthKey=month||new Date().toISOString().slice(0,7);
 const monthDate=new Date(monthKey+'-01T12:00:00Z');
 const daysInMonth=new Date(Date.UTC(monthDate.getUTCFullYear(),monthDate.getUTCMonth()+1,0)).getUTCDate();
 const offset=(monthDate.getUTCDay()+6)%7;
 function moveMonth(delta:number){const next=new Date(monthDate);next.setUTCMonth(next.getUTCMonth()+delta);setMonth(next.toISOString().slice(0,7));}
 if(!page) return <main className={`${styles.shell} ${styles.loading}`}><p role="status">{error||'Loading Availability…'}</p></main>;
 return <main className={styles.shell} style={{'--booking-glow':/^#[0-9a-f]{6}$/i.test(page.shadow_color||'')?page.shadow_color:'#8051d8'} as CSSProperties}><div className={`${styles.card} ${page.layout_style==='vertical'?styles.vertical:''}`}>
  <aside className={styles.info}>
   {page.logo_url&&<img src={page.logo_url} alt="" className={styles.logo}/>}
   <p className={styles.eyebrow}>BOOK A MEETING</p><h1>{page.title}</h1>
   <p>{page.description}</p>
   <div className={styles.meta}><Clock/><span>{page.duration_minutes} min</span></div>
   <div className={styles.meta}><Video/><span>Your meeting link will be emailed shortly after booking.</span></div>
   {slot&&<div className={styles.summary}><CalendarDays size={16}/><div>{formatSlot(slot,zone)}<small>{zone.replace(/_/g,' ')}</small></div></div>}
   <div className={styles.zoneNote}><span/><div>Times shown in {zone.replace(/_/g,' ')}</div></div>
  </aside>
  <section className={styles.content}>
   {step==='success'?<div className={styles.success}><span className={styles.check}><Check size={38}/></span><p className={styles.eyebrow}>BOOKING CONFIRMED</p><h2>Your booking is confirmed.</h2><p>We will email your meeting link shortly.</p>{emailSent&&<p>Your booking confirmation has been emailed to you.</p>}<div className={styles.summary}>{formatSlot(slot,zone)}<small>{zone}</small></div></div>
   :step==='details'?<form className={styles.details} onSubmit={async e=>{
     e.preventDefault();setBusy(true);setError('');
     const data=new FormData(e.currentTarget);
     try {
      const r=await fetch('/api/bookings/'+params.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:data.get('name'),email:data.get('email'),notes:data.get('notes'),website:data.get('website'),startsAt:slot,timeZone:zone,pageUrl:sourcePage.current})});
      const result=await r.json();if(!r.ok)throw new Error(result.error);
      setEmailSent(result.emailSent);setStep('success');
     }catch(e){setError(e instanceof Error?e.message:'Unable to submit.');}finally{setBusy(false);}
    }}><button type="button" className={styles.back} onClick={()=>{setStep('time');setError('');}}><ChevronLeft size={16}/> Back to times</button><h2>Enter your details</h2><label>Name<input name="name" required maxLength={120} autoComplete="name"/></label><label>Email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label><label>Anything you would like to share?<textarea name="notes" maxLength={2000} rows={4}/></label><div hidden><input name="website" tabIndex={-1} autoComplete="off"/></div>{error&&<p role="alert" className={styles.error}>{error}</p>}<button className={styles.primary} disabled={busy}>{busy?'Sending…':'Request meeting'}</button></form>
   :<><header className={styles.header}><div><div className={styles.stepLabel}>STEP 01 <span>OF 02</span></div><h2>Select a Date &amp; Time</h2></div><span className={styles.duration}>{page.duration_minutes} MIN</span></header>
   {!dates.length?<p>No available times right now. Please check again later.</p>:<div className={styles.picker}>
    <div className={styles.calendarColumn}>
     <div className={styles.calendar}><div className={styles.month}>
      <button type="button" aria-label="Previous month" disabled={monthKey<=dates[0].slice(0,7)} onClick={()=>moveMonth(-1)}><ChevronLeft size={16}/></button>
      <strong>{new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(monthDate)}</strong>
      <button type="button" aria-label="Next month" disabled={monthKey>=dates[dates.length-1].slice(0,7)} onClick={()=>moveMonth(1)}><ChevronRight size={16}/></button>
     </div><div className={styles.days}>
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><small key={d}>{d}</small>)}
      {Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}
      {Array.from({length:daysInMonth},(_,i)=>{const key=monthKey+'-'+String(i+1).padStart(2,'0');return <button type="button" key={key} disabled={!dates.includes(key)} aria-pressed={selectedDate===key} aria-label={key} className={selectedDate===key?styles.selected:''} onClick={()=>{setDate(key);setSlot('');}}>{i+1}</button>;})}
     </div></div>
     {page.show_timezone&&<div className={styles.timezone}><label htmlFor="booking-zone">Time zone</label><div className={styles.zoneSelect}><Globe size={15}/><select id="booking-zone" value={zone} onChange={e=>{setZone(e.target.value);setDate('');setSlot('');}}>{Array.from(new Set([page.time_zone,...bookingZones])).map(z=><option key={z} value={z}>{z.replace(/_/g,' ')}</option>)}</select></div></div>}
    </div>
    <div className={styles.timeColumn}><h3>Available times</h3>
     {!selectedDate?<div className={styles.empty}>Select a day on the calendar to see available times.</div>:<><p className={styles.dateCaption}>{new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(selectedDate+'T12:00:00Z'))}</p><div className={styles.slots}>
      {slots.map(s=><button key={s} disabled={bookedSlots.includes(s)} title={bookedSlots.includes(s)?'Already booked':undefined} onClick={()=>setSlot(s)} aria-pressed={slot===s} className={slot===s?styles.selected:''}>{new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(s))}{bookedSlots.includes(s)&&<small>Booked</small>}</button>)}
     </div>{slot&&<button className={styles.primary} onClick={()=>setStep('details')}>Next <ArrowRight size={16}/></button>}</>}
    </div>
   </div>}</>}
  </section>
 </div><p className={styles.privacy}><Lock/>Your details are only used to arrange this conversations.</p></main>;
}
