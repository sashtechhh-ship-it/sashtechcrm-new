export type BookingPage = {
 id: string; site_id: string; title: string; description: string; logo_url: string; shadow_color?: string; layout_style?: 'horizontal' | 'vertical';
 duration_minutes: number; time_zone: string; show_timezone: boolean; slots: string[]; published: boolean;
};
export const bookingZones = ['Asia/Karachi','UTC','America/New_York','America/Chicago','America/Denver','America/Los_Angeles','Europe/London','Europe/Paris','Asia/Dubai','Asia/Kolkata','Asia/Singapore','Australia/Sydney'];
export function formatSlot(iso: string, timeZone: string) {
 return new Intl.DateTimeFormat('en-US',{timeZone,weekday:'long',month:'long',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(iso));
}
export function localSlotToUtc(local: string, timeZone: string): string {
 const target = Date.parse(local + ':00Z');
 if (!Number.isFinite(target)) throw new Error('Choose a valid date and time.');
 let timestamp = target;
 for (let i=0;i<3;i++) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp)).map(p=>[p.type,p.value]));
  const displayed = Date.parse(parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute+':'+parts.second+'Z');
  timestamp += target-displayed;
 }
 const check = new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(timestamp)).replace(' ','T');
 if(check!==local) throw new Error('That local time does not exist due to a clock change.');
 return new Date(timestamp).toISOString();
}

export function weekdaySlots(timeZone: string, duration: number, now = new Date()): string[] {
 const today = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const first = new Date(today+'T12:00:00Z');
 const slots: string[]=[];
 for(let day=0;day<60;day++){
  const date=new Date(first);date.setUTCDate(first.getUTCDate()+day);
  if(date.getUTCDay()===0||date.getUTCDay()===6)continue;
  const key=date.toISOString().slice(0,10);
  for(let minute=9*60;minute+duration<=21*60;minute+=duration){
   const time=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
   const iso=localSlotToUtc(key+'T'+time,timeZone);
   if(Date.parse(iso)>now.getTime())slots.push(iso);
  }
 }
 return slots;
}