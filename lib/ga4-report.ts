export function analyticsRange(start:unknown,end:unknown){
 const valid=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 if(!valid(start)||!valid(end)||start>end||(Date.parse(end)-Date.parse(start))/86400000>365)throw new Error('Select a valid range of up to 366 days.');
 return {startDate:start,endDate:end};
}
export function analyticsRequests(propertyId:string,range:{startDate:string;endDate:string}){
 const base={property:'properties/'+propertyId,dateRanges:[range],metrics:[{name:'sessions'},{name:'screenPageViews'},{name:'activeUsers'}]};
 return [
  {...base,dimensions:[{name:'date'}],orderBys:[{dimension:{dimensionName:'date'}}],limit:366},
  {...base},
  {...base,dimensionFilter:{filter:{fieldName:'sessionDefaultChannelGroup',stringFilter:{matchType:'EXACT' as const,value:'Organic Search'}}}},
 ];
}
export function analyticsResponse(daily:any,totals:any,organic:any,range:{startDate:string;endDate:string}){
 const metric=(row:any,index:number)=>Number(row?.metricValues?.[index]?.value)||0;
 const rows=new Map<string,any>((daily.rows||[]).map((row:any)=>[row.dimensionValues?.[0]?.value,{sessions:metric(row,0),pageviews:metric(row,1),users:metric(row,2)}]));
 const dates=[];
 for(let time=Date.parse(range.startDate);time<=Date.parse(range.endDate);time+=86400000){const date=new Date(time).toISOString().slice(0,10).replace(/-/g,'');dates.push({date,...(rows.get(date)||{sessions:0,pageviews:0,users:0})});}
 return {rows:dates,totals:{sessions:metric(totals.rows?.[0],0),pageviews:metric(totals.rows?.[0],1),users:metric(totals.rows?.[0],2),organicUsers:metric(organic.rows?.[0],2),organicSessions:metric(organic.rows?.[0],0)},dateRange:range,timeZone:daily.metadata?.timeZone||'UTC',thresholded:[daily,totals,organic].some(r=>r.metadata?.subjectToThresholding===true)};
}
