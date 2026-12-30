// 'use client';

// import React, { useEffect, useState, useMemo } from 'react';
// import { 
//   ArrowLeft, 
//   Copy, 
//   Check, 
//   Key, 
//   Phone, 
//   FileText, 
//   DollarSign, 
//   Users, 
//   Percent,
//   Trash2,
//   RefreshCw,
//   X,
//   Pencil,
//   Calendar as CalendarIcon,
//   ChevronRight,
//   Filter,
//   FileSpreadsheet
// } from 'lucide-react';
// import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
// import { format, subDays, endOfMonth, isWithinInterval, endOfDay } from 'date-fns';
// import { Lead, Site, supabase } from '@/lib/supabase';
// import { useParams } from 'next/navigation';

// // Helpers for the standalone environment
// const parseISO = (s: string) => new Date(s);
// const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
// const startOfDay = (d: Date) => {
//   const r = new Date(d);
//   r.setHours(0, 0, 0, 0);
//   return r;
// };

// // UI Helper Components
// const Card = ({ children, className = "", ...props }: any) => (
//   <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ${className}`} {...props}>{children}</div>
// );
// const CardHeader = ({ children, className = "" }: any) => (
//   <div className={`p-6 pb-4 ${className}`}>{children}</div>
// );
// const CardTitle = ({ children, className = "" }: any) => (
//   <h3 className={`text-lg font-semibold text-slate-900 ${className}`}>{children}</h3>
// );
// const CardDescription = ({ children, className = "" }: any) => (
//   <p className={`text-sm text-slate-500 mt-1 ${className}`}>{children}</p>
// );
// const CardContent = ({ children, className = "" }: any) => (
//   <div className={`p-6 pt-0 ${className}`}>{children}</div>
// );
// const Button = ({ children, onClick, variant = "primary", size = "md", className = "", title = "", disabled = false }: any) => {
//   const variants: any = {
//     primary: "bg-slate-900 text-white hover:bg-slate-800",
//     outline: "border border-slate-200 text-slate-700 hover:bg-slate-50",
//     ghost: "text-slate-600 hover:bg-slate-100",
//     secondary: "bg-slate-100 text-slate-900 hover:bg-slate-200",
//     success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-md shadow-emerald-200"
//   };
//   const sizes: any = {
//     sm: "px-3 py-1.5 text-xs",
//     md: "px-4 py-2 text-sm",
//     icon: "p-2"
//   };
//   return (
//     <button 
//       title={title} 
//       onClick={onClick} 
//       disabled={disabled}
//       className={`inline-flex items-center justify-center font-medium rounded-lg transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none ${variants[variant]} ${sizes[size]} ${className}`}
//     >
//       {children}
//     </button>
//   );
// };
// const Badge = ({ children, variant = "primary", className = "" }: any) => {
//   const variants: any = {
//     primary: "bg-blue-100 text-blue-700",
//     secondary: "bg-slate-100 text-slate-700",
//     outline: "border border-slate-200 text-slate-600"
//   };
//   return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${variants[variant]} ${className}`}>{children}</span>
// };

// export default function SiteDetailsPage() {
//   const { id: siteId } = useParams();
//   const [site, setSite] = useState<Site | null>(null);
//   const [leads, setLeads] = useState<Lead[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [copied, setCopied] = useState(false);
//   const [openLeadId, setOpenLeadId] = useState<string | null>(null);
//   const [analyticsData, setAnalyticsData] = useState<any[]>([]);
//   const [showArchived, setShowArchived] = useState(false);
//   const [activeTab, setActiveTab] = useState<'chart' | 'table'>('chart');
//   const [role, setRole] = useState<'admin' | 'user' | null>(null);
//   const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);

//   // Date Filtering State
//   const [startDate, setStartDate] = useState<string>(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
//   const [endDate, setEndDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));

//   // Lead Value Editing State
//   const [isEditingValue, setIsEditingValue] = useState(false);
//   const [leadValueInput, setLeadValueInput] = useState('');

//   useEffect(() => {
//     loadSiteData();
//     setRole('admin');
//   }, [siteId]);

//   useEffect(() => {
//     if (site?.ga4_property_id) {
//       loadAnalytics(site.ga4_property_id);
//     }
//   }, [site]);

//   const loadSiteData = async () => {
//     const { data: siteData } = await (supabase.from('site_dashboard').select('*').eq('id', siteId).single() as any);
//     const { data: leadsData } = await (supabase.from('leads').select('*').eq('site_id', siteId) as any);

//     if (siteData) setSite(siteData);
//     if (leadsData) setLeads(leadsData);
//     setLoading(false);
//   };

//   const loadAnalytics = async (propertyId?: string) => {
//     if (!propertyId) return;
//     const mockData = Array.from({ length: 30 }, (_, i) => ({
//       date: format(subDays(new Date(), 29 - i), 'yyyyMMdd'),
//       sessions: Math.floor(Math.random() * 500) + 100,
//       pageviews: Math.floor(Math.random() * 1200) + 300,
//       users: Math.floor(Math.random() * 400) + 50,
//     }));
//     setAnalyticsData(mockData);
//   };

//   const handleCsvUpload = async (rows: any[]) => {
//     if (!site) return;

//     const leadsToInsert = rows.map(row => {
//       // Map based on the accidental data removal snippet provided
//       // Snip: First Name, Last Name, Gender, Phone Number, Email Address, Form Name (ID), Submission ID, Created At, User Agent, User IP, Referrer
      
//       const formIdMatch = row["Form Name (ID)"]?.match(/\(([^)]+)\)/);
//       const formId = formIdMatch ? formIdMatch[1] : (row["Submission ID"] || 'unknown');
      
//       const fields: Record<string, any> = {};
//       const metadataKeys = ["Form Name (ID)", "Submission ID", "Created At", "User ID", "User Agent", "User IP", "Referrer"];
      
//       Object.keys(row).forEach(key => {
//         if (!metadataKeys.includes(key) && row[key]) {
//           fields[key.toLowerCase().replace(/\s+/g, '-')] = row[key];
//         }
//       });

//       // Special handling to match the WordPress structure requested
//       return {
//         site_id: site.id,
//         created_at: row["Created At"] ? new Date(row["Created At"]).toISOString() : new Date().toISOString(),
//         type: 'form',
//         source: 'CSV Recovery',
//         status: 'new',
//         data: {
//           url: row["Referrer"] || false,
//           fields: fields,
//           form_id: formId,
//           form_type: "Wordpress Recovery",
//           form_title: row["Form Name (ID)"] || "Recovered Form",
//           ip_address: row["User IP"] || '',
//           user_agent: row["User Agent"] || ''
//         }
//       };
//     });

//     const { error } = await (supabase.from('leads').insert(leadsToInsert) as any);
//     if (error) throw new Error(error.message);
    
//     await loadSiteData();
//   };

//   const updateLeadStatus = async (e: React.MouseEvent, leadId: string, newStatus: string) => {
//     e.stopPropagation();
//     setLeads(current => current.map(l => l.id === leadId ? { ...l, status: newStatus as any } : l));
//     await (supabase.from('leads').update({ status: newStatus }).eq('id', leadId) as any);
//   };

//   const copyApiKey = () => {
//     if (site) {
//       navigator.clipboard.writeText(site.api_key);
//       setCopied(true);
//       setTimeout(() => setCopied(false), 2000);
//     }
//   };

//   const saveLeadValue = async () => {
//     if (!site) return;
//     const newVal = parseFloat(leadValueInput);
//     if (!isNaN(newVal) && newVal >= 0) {
//       await (supabase.from('sites').update({ lead_value: newVal }).eq('id', site.id) as any);
//       setSite({ ...site, lead_value: newVal });
//       setIsEditingValue(false);
//     }
//   };

//   const filteredLeads = useMemo(() => {
//     return leads.filter(lead => {
//       const leadDate = parseISO(lead.created_at);
//       const isWithinRange = isWithinInterval(leadDate, {
//         start: startOfDay(parseISO(startDate)),
//         end: endOfDay(parseISO(endDate))
//       });
      
//       const statusMatch = showArchived ? lead.status === 'archived' : lead.status !== 'archived';
//       return isWithinRange && statusMatch;
//     });
//   }, [leads, startDate, endDate, showArchived]);

//   const stats = useMemo(() => {
//     const activeOnly = leads.filter(l => l.status !== 'archived' && isWithinInterval(parseISO(l.created_at), {
//       start: startOfDay(parseISO(startDate)),
//       end: endOfDay(parseISO(endDate))
//     }));

//     const formLeads = activeOnly.filter(l => l.type === 'form');
//     const callLeads = activeOnly.filter(l => l.type === 'call');
    
//     const filteredAnalytics = analyticsData.filter(row => {
//       const rowDate = parseISO(`${row.date.slice(0,4)}-${row.date.slice(4,6)}-${row.date.slice(6,8)}`);
//       return isWithinInterval(rowDate, {
//         start: startOfDay(parseISO(startDate)),
//         end: endOfDay(parseISO(endDate))
//       });
//     });

//     const totalVisitors = filteredAnalytics.reduce((acc, curr) => acc + curr.users, 0);
//     const estimatedRevenue = activeOnly.length * (site?.lead_value || 0);
//     const conversionRate = totalVisitors > 0 ? ((activeOnly.length / totalVisitors) * 100).toFixed(2) : '0.00';

//     return {
//       activeCount: activeOnly.length,
//       formCount: formLeads.length,
//       callCount: callLeads.length,
//       totalVisitors,
//       estimatedRevenue,
//       conversionRate,
//       filteredAnalytics
//     };
//   }, [leads, site, analyticsData, startDate, endDate]);

//   if (loading) return (
//     <div className="flex flex-col items-center justify-center min-h-[400px]">
//       <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-900"></div>
//       <p className="mt-4 text-slate-500 font-medium">Fetching site data...</p>
//     </div>
//   );

//   if (!site) return <div className="p-10 text-center">Site not found.</div>;

//   return (
//     <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-8 animate-in fade-in duration-500">
//       {isCsvModalOpen && (
//         <CSVUploader
//           onUpload={handleCsvUpload} 
//           onClose={() => setIsCsvModalOpen(false)} 
//         />
//       )}

//       {/* Header & Date Filter */}
//       <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
//         <div>
//           <div className="flex items-center gap-3 mb-2">
//             <Button variant="ghost" size="sm" className="-ml-2">
//               <ArrowLeft className="h-4 w-4 mr-2" />
//               Dashboard
//             </Button>
//           </div>
//           <h1 className="text-4xl font-semibold text-slate-900 tracking-tight">{site.site_url}</h1>
//           <p className="text-slate-500 mt-1 flex items-center gap-2">
//             <Badge variant="secondary" className="font-mono">{site.id}</Badge>
//             <span>Analytics & Lead Performance</span>
//           </p>
//         </div>

//         <div className="flex flex-col sm:flex-row items-center gap-3">
//           <Button 
//             variant="success" 
//             size="md" 
//             className="w-full sm:w-auto"
//             onClick={() => setIsCsvModalOpen(true)}
//           >
//             <FileSpreadsheet className="h-4 w-4 mr-2" />
//             Recover Data via CSV
//           </Button>

//           <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-1.5 flex items-center gap-1 w-full sm:w-auto">
//              <div className="flex items-center gap-2 px-3">
//                 <CalendarIcon className="h-4 w-4 text-slate-400" />
//                 <div className="flex items-center gap-2 text-sm font-medium">
//                   <input type="date" value={startDate} onChange={(e) => { if(!e.target.value)return;setStartDate(e.target.value);if(e.target.value>endDate)setEndDate(e.target.value); }} className="focus:outline-none rounded px-1 transition-all" />
//                   <ChevronRight className="h-4 w-4 text-slate-300" />
//                   <input type="date" value={endDate} onChange={(e) => { if(!e.target.value)return;setEndDate(e.target.value);if(e.target.value<startDate)setStartDate(e.target.value); }} className="focus:outline-none rounded px-1 transition-all" />
//                 </div>
//              </div>
//              <div className="h-8 w-px bg-slate-100 mx-1"></div>
//              <Button variant="ghost" size="sm" className="text-blue-600" onClick={() => {
//                  setStartDate(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
//                  setEndDate(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
//                }}>
//                Month
//              </Button>
//           </div>
//         </div>
//       </div>

//       {/* API Key Card */}
//       <Card className="bg-slate-900 border-slate-800">
//         <CardHeader>
//           <CardTitle className="text-white flex items-center gap-2">
//             <Key className="h-5 w-5 text-blue-400" />
//             Integrate WordPress Plugin
//           </CardTitle>
//           <CardDescription className="text-slate-400">
//             Use this key to start tracking leads on your WordPress site.
//           </CardDescription>
//         </CardHeader>
//         <CardContent>
//           <div className="flex items-center gap-3">
//             <div className="flex-1 font-mono text-sm bg-slate-800 text-blue-300 p-4 rounded-lg border border-slate-700 break-all select-all">
//               {site.api_key}
//             </div>
//             <Button variant="primary" className="h-[52px] px-6 bg-blue-600 hover:bg-blue-500 text-white" onClick={copyApiKey}>
//               {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
//               <span className="ml-2 hidden sm:inline">{copied ? 'Copied' : 'Copy Key'}</span>
//             </Button>
//           </div>
//         </CardContent>
//       </Card>

//       {/* Metrics Grid */}
//       <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
//         {[
//           { label: 'Active Leads', value: stats.activeCount, sub: `${leads.length - stats.activeCount} archived`, icon: FileText, color: 'text-blue-600' },
//           { label: 'Form Leads', value: stats.formCount, sub: 'WP Contact Forms', icon: Pencil, color: 'text-purple-600' },
//           { label: 'Call Leads', value: stats.callCount, sub: 'Phone tracking', icon: Phone, color: 'text-green-600' },
//           { label: 'Est. Revenue', value: `$${stats.estimatedRevenue.toFixed(2)}`, sub: `$${site.lead_value}/lead`, icon: DollarSign, color: 'text-emerald-600' },
//           { label: 'Organic Traffic', value: stats.totalVisitors.toLocaleString(), sub: 'Unique visitors', icon: Users, color: 'text-orange-600' },
//           { label: 'Conversion Rate', value: `${stats.conversionRate}%`, sub: 'Efficiency in range', icon: Percent, color: 'text-indigo-600' },
//         ].map((m, i) => (
//           <Card key={i} className="hover:border-slate-300 transition-all group">
//             <CardHeader className="flex flex-row items-center justify-between pb-2">
//               <span className="text-sm font-medium text-slate-500 uppercase tracking-wider">{m.label}</span>
//               <div className={`p-2 rounded-lg bg-slate-50 group-hover:bg-white transition-colors ${m.color}`}>
//                 <m.icon className="h-5 w-5" />
//               </div>
//             </CardHeader>
//             <CardContent>
//               <div className="text-3xl font-semibold text-slate-900 tracking-tight">{m.value}</div>
//               <p className="text-xs text-slate-500 mt-1 font-medium">{m.sub}</p>
//             </CardContent>
//           </Card>
//         ))}
//       </div>

//       <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
//         <div className="lg:col-span-2 space-y-8">
//           <Card className="h-full">
//             <CardHeader className="flex flex-row items-center justify-between">
//               <div>
//                 <CardTitle>Google Analytics (GA4)</CardTitle>
//                 <CardDescription>Performance trends for the selected period</CardDescription>
//               </div>
//               <div className="flex bg-slate-100 p-1 rounded-lg">
//                 <button onClick={() => setActiveTab('chart')} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${activeTab === 'chart' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}>Chart</button>
//                 <button onClick={() => setActiveTab('table')} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${activeTab === 'table' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}>Data</button>
//               </div>
//             </CardHeader>
//             <CardContent>
//               {activeTab === 'chart' ? (
//                 <div className="h-80 w-full mt-4">
//                   <ResponsiveContainer width="100%" height="100%">
//                     <AreaChart data={stats.filteredAnalytics}>
//                       <defs>
//                         <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
//                           <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.1}/>
//                           <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
//                         </linearGradient>
//                       </defs>
//                       <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
//                       <XAxis dataKey="date" tickFormatter={(v) => `${v.slice(6,8)}/${v.slice(4,6)}`} tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
//                       <YAxis tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
//                       <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
//                       <Area type="monotone" dataKey="users" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorUsers)" name="Visitors" />
//                     </AreaChart>
//                   </ResponsiveContainer>
//                 </div>
//               ) : (
//                 <div className="overflow-x-auto mt-4 rounded-2xl border border-slate-100">
//                   <table className="w-full text-sm text-left">
//                     <thead className="bg-slate-50 text-slate-500 font-medium">
//                       <tr>
//                         <th className="px-4 py-3">Date</th>
//                         <th className="px-4 py-3">Users</th>
//                         <th className="px-4 py-3">Sessions</th>
//                       </tr>
//                     </thead>
//                     <tbody className="divide-y divide-slate-50">
//                       {stats.filteredAnalytics.map((row, idx) => (
//                         <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
//                           <td className="px-4 py-3 text-slate-900 font-medium">{format(parseISO(`${row.date.slice(0,4)}-${row.date.slice(4,6)}-${row.date.slice(6,8)}`), 'MMM dd, yyyy')}</td>
//                           <td className="px-4 py-3 text-slate-600">{row.users}</td>
//                           <td className="px-4 py-3 text-slate-600">{row.sessions}</td>
//                         </tr>
//                       ))}
//                     </tbody>
//                   </table>
//                 </div>
//               )}
//             </CardContent>
//           </Card>
//         </div>

//         <div className="space-y-8">
//           <Card>
//             <CardHeader><CardTitle>Configuration</CardTitle></CardHeader>
//             <CardContent className="space-y-6">
//               <div className="flex items-center justify-between">
//                 <span className="text-sm font-medium text-slate-600">Lead Value (USD)</span>
//                 {role === "admin" ? (
//                   isEditingValue ? (
//                     <div className="flex items-center gap-1">
//                       <input type="number" value={leadValueInput} onChange={(e) => setLeadValueInput(e.target.value)} className="w-20 px-2 py-1 border rounded text-sm outline-none focus:ring-2 focus:ring-slate-400" />
//                       <Button size="icon" variant="ghost" className="text-green-600" onClick={saveLeadValue}><Check className="h-4 w-4" /></Button>
//                       <Button size="icon" variant="ghost" className="text-red-500" onClick={() => setIsEditingValue(false)}><X className="h-4 w-4" /></Button>
//                     </div>
//                   ) : (
//                     <div className="flex items-center gap-2 group cursor-pointer" onClick={() => { setLeadValueInput(site.lead_value.toString()); setIsEditingValue(true); }}>
//                       <span className="text-lg font-semibold text-slate-900">${site.lead_value.toFixed(2)}</span>
//                       <Pencil className="h-3 w-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
//                     </div>
//                   )
//                 ) : <span className="text-lg font-semibold text-slate-900">${site.lead_value.toFixed(2)}</span>}
//               </div>
//               <div className="h-px bg-slate-100"></div>
//               <div className="flex items-center justify-between">
//                 <span className="text-sm font-medium text-slate-600">GA4 Property</span>
//                 <Badge variant="secondary" className="font-mono">{site.ga4_property_id || 'Not Set'}</Badge>
//               </div>
//               <div className="flex items-center justify-between">
//                 <span className="text-sm font-medium text-slate-600">Created At</span>
//                 <span className="text-sm text-slate-900 font-medium">{format(parseISO(site.created_at), 'MMM dd, yyyy')}</span>
//               </div>
//             </CardContent>
//           </Card>

//           <Card className="bg-blue-50/50 border-blue-100">
//             <CardHeader className="pb-2">
//               <CardTitle className="text-sm text-blue-900 flex items-center gap-2">
//                 <Filter className="h-4 w-4" />
//                 Quick Filter Status
//               </CardTitle>
//             </CardHeader>
//             <CardContent>
//                <div className="flex items-center justify-between bg-white p-3 rounded-2xl border border-blue-100 shadow-sm">
//                   <span className="text-sm font-semibold text-slate-700">Show Archived Leads</span>
//                   <label className="relative inline-flex items-center cursor-pointer">
//                     <input type="checkbox" className="sr-only peer" checked={showArchived} onChange={() => setShowArchived(!showArchived)} />
//                     <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer-checked:bg-blue-600 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
//                   </label>
//                </div>
//             </CardContent>
//           </Card>
//         </div>
//       </div>

//       {/* Leads List */}
//       <Card>
//         <CardHeader className="flex flex-row items-center justify-between">
//           <div>
//             <CardTitle>{showArchived ? 'Archived Leads' : 'Active Form Queries'}</CardTitle>
//             <CardDescription>Records from {startDate} to {endDate}</CardDescription>
//           </div>
//           <Badge variant={showArchived ? 'secondary' : 'primary'}>{filteredLeads.length} Total</Badge>
//         </CardHeader>
//         <CardContent>
//           {filteredLeads.length === 0 ? (
//             <div className="py-20 text-center bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
//               <FileText className="h-10 w-10 text-slate-300 mx-auto mb-4" />
//               <p className="text-slate-500 font-medium">No leads found in this period.</p>
//             </div>
//           ) : (
//             <div className="space-y-3">
//               {filteredLeads.map((lead) => (
//                 <div key={lead.id} className={`group rounded-2xl border transition-all duration-200 overflow-hidden ${lead.status === 'archived' ? 'bg-slate-50 border-slate-200 opacity-80' : 'bg-white hover:border-blue-200 hover:shadow-md border-slate-100'}`}>
//                   <div className="p-4 flex items-center justify-between cursor-pointer select-none" onClick={() => setOpenLeadId(openLeadId === lead.id ? null : lead.id)}>
//                     <div className="flex items-center gap-4">
//                       <div className={`p-2.5 rounded-2xl ${lead.type === 'call' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
//                         {lead.type === 'call' ? <Phone className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
//                       </div>
//                       <div>
//                         <div className="flex items-center gap-2">
//                           <span className="font-semibold text-slate-900 capitalize">{lead.type} Lead</span>
//                           <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500 uppercase tracking-wider font-semibold">{lead.source}</span>
//                         </div>
//                         <span className="text-xs text-slate-400 font-medium">{format(parseISO(lead.created_at), 'MMM dd, yyyy • hh:mm a')}</span>
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-3">
//                       <Button variant="ghost" size="icon" className="text-slate-400 hover:text-red-500" onClick={(e: any) => updateLeadStatus(e, lead.id, lead.status === 'archived' ? 'new' : 'archived')}>
//                         {lead.status === 'archived' ? <RefreshCw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
//                       </Button>
//                       <ChevronRight className={`h-5 w-5 text-slate-300 transition-transform duration-300 ${openLeadId === lead.id ? 'rotate-90' : ''}`} />
//                     </div>
//                   </div>

//                   {openLeadId === lead.id && (
//                     <div className="px-4 pb-6 pt-2 animate-in slide-in-from-top-2">
//                       <div className="bg-slate-50/50 rounded-2xl p-5 border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-8">
//                         <div className="space-y-4">
//                           <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest flex items-center gap-2">
//                              <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
//                              Form Fields
//                           </h4>
//                           <div className="space-y-3">
//                             {lead.data?.fields ? Object.entries(lead.data.fields).map(([k, v]) => (
//                               <div key={k} className="flex flex-col">
//                                 <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-tight">{k.replace(/-/g, ' ')}</span>
//                                 <span className="text-sm text-slate-700 font-semibold">{String(v)}</span>
//                               </div>
//                             )) : <p className="text-sm text-slate-500 italic">No specific data available.</p>}
//                           </div>
//                         </div>

//                         <div className="space-y-4">
//                           <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest flex items-center gap-2">
//                              <div className="w-1.5 h-1.5 rounded-full bg-orange-500"></div>
//                              Session Info
//                           </h4>
//                           <div className="grid grid-cols-1 gap-4">
//                             {[
//                               { label: 'Origin URL', value: lead.data?.url },
//                               { label: 'Form Name', value: lead.data?.form_title },
//                               { label: 'IP Address', value: lead.data?.ip_address },
//                               { label: 'Agent', value: lead.data?.user_agent },
//                             ].map((item, idx) => item.value ? (
//                               <div key={idx} className="flex flex-col">
//                                 <span className="text-[10px] font-semibold text-slate-400 uppercase">{item.label}</span>
//                                 <span className="text-xs text-slate-600 truncate max-w-full" title={String(item.value)}>{String(item.value)}</span>
//                               </div>
//                             ) : null)}
//                           </div>
//                         </div>
//                       </div>
//                     </div>
//                   )}
//                 </div>
//               ))}
//             </div>
//           )}
//         </CardContent>
//       </Card>
//     </div>
//   );
// }

'use client';
import {csvCell} from '@/lib/csv';
import { useDashboard } from '@/components/dashboard/dashboard-context';

import React, { useEffect, useState, useMemo } from 'react';

import { 
  ArrowLeft, 
  Copy, 
  Check, 
  Key, 
  Phone, 
  FileText, 
  Trophy, 
  Users, 
  Percent,
  Trash2,
  RefreshCw,
  X,
  Pencil,
  Calendar as CalendarIcon,
  ChevronRight,
  Filter,
  Download,
FileSpreadsheet
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, AreaChart, Area } from "recharts";
import { format, subDays, startOfMonth, endOfMonth, isWithinInterval, startOfDay, endOfDay, parseISO } from 'date-fns';
import { useParams } from 'next/navigation';
import { Lead, Site, supabase } from '@/lib/supabase';
import Link from 'next/link';
import { CSVUploader } from './CSVUploader';
import { WebflowSettings } from '@/components/dashboard/webflow-settings';
import { SiteEmailSettings } from '@/components/dashboard/site-email-settings';
import { LeadDataTable } from '@/components/dashboard/lead-data-table';


// UI Helper Components
const Card = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
  key?: React.Key;
}) => (
  <div
    className={`
      bg-white dark:bg-zinc-950
      rounded-2xl
      border border-slate-200 dark:border-zinc-800
      shadow-sm dark:shadow-none
      overflow-hidden
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </div>
);

const CardHeader = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
  key?: React.Key;
}) => (
  <div
    className={`
      p-6 pb-4
      border-b border-transparent dark:border-zinc-800
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </div>
);

const CardTitle = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
  key?: React.Key;
}) => (
  <h3
    className={`
      text-lg font-semibold
      text-slate-900 dark:text-violet-300
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </h3>
);

const CardDescription = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
  key?: React.Key;
}) => (
  <p
    className={`
      text-sm
      text-slate-500 dark:text-slate-400
      mt-1
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </p>
);

const CardContent = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
  key?: React.Key;
}) => (
  <div
    className={`
      p-6
      text-slate-700 dark:text-slate-300
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </div>
);

const Button = ({
  children,
  onClick,
  variant = "primary",
  size = "md",
  className = "",
  title = "",
}: any) => {
  const variants: any = {
    primary:
      "bg-slate-900 text-white hover:bg-slate-800 dark:bg-[#7954f7] dark:text-black dark:hover:bg-[#7954f7]/90",
    outline:
      "border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#7954f7]/30 dark:text-violet-300 dark:hover:bg-[#7954f7]/10",
    ghost:
      "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#7954f7]/10",
    secondary:
      "bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800",
  };

  const sizes: any = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-sm",
    icon: "p-2",
  };

  return (
    <button
      title={title}
      onClick={onClick}
      className={`
        inline-flex items-center justify-center
        font-medium rounded-lg
        transition-all duration-300
        focus:outline-none focus:ring-2 focus:ring-[#7954f7]
        ${variants[variant]}
        ${sizes[size]}
        ${className}
      `}
    >
      {children}
    </button>
  );
};

const Badge = ({ children, variant = "primary", className = "" }: any) => {
  const variants: any = {
    primary:
      "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
    secondary:
      "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-violet-300",
    outline:
      "border border-slate-200 text-slate-500 dark:text-slate-400 dark:border-[#7954f7]/30 dark:text-violet-300",
  };

  return (
    <span
      className={`
        inline-flex items-center
        px-2.5 py-0.5
        rounded-full
        text-xs font-medium
        transition-colors duration-300
        ${variants[variant]}
        ${className}
      `}
    >
      {children}
    </span>
  );
};

export default function App() {
  const { id: siteId } = useParams();
  const [site, setSite] = useState<Site | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [openLeadId, setOpenLeadId] = useState<string | null>(null);
  const [analyticsData, setAnalyticsData] = useState<any[]>([]);
  const [analyticsTotals,setAnalyticsTotals]=useState<{sessions:number;users:number;organicUsers:number}|null>(null);
  const [analyticsLoading,setAnalyticsLoading]=useState(false);
  const [analyticsError,setAnalyticsError]=useState('');
  const [analyticsZone,setAnalyticsZone]=useState('UTC');
  const [analyticsThresholded,setAnalyticsThresholded]=useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [activeTab, setActiveTab] = useState('chart');
  const { can } = useDashboard();
  const canManage = can('websites', 'manage');
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  // NEW STATES FOR EDITING SOURCE
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [tempSource, setTempSource] = useState("");
  const [editingGa4, setEditingGa4] = useState(false);
  const [ga4Draft, setGa4Draft] = useState("");
  const [ga4Saving, setGa4Saving] = useState(false);
  const [ga4Message, setGa4Message] = useState("");
      
  const getLeadDisplayValue = (key: string, value: any, data: Lead['data']) => {
    const raw = getFieldValue(value);
    if (key !== 'startsAt') return raw;
    const date = new Date(raw);
    if (!raw || !Number.isFinite(date.getTime())) return raw;
    const timeZone = getFieldValue(data?.fields?.timeZone ?? data?.timeZone) || 'UTC';
    try {
      const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
      const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
      return time + ' · ' + day + ' (' + timeZone + ')';
    } catch { return raw; }
  };
  // Helper function for CSV generation
  const getFieldValue = (val: any) => {
    if (val == null) return '';
    if (typeof val === 'object') {
      if ('value' in val) return String(val.value);
      if ('first' in val || 'last' in val) {
        return [val.first, val.middle, val.last].filter(Boolean).join(' ');
      }
      return JSON.stringify(val);
    }
    return String(val);
  };


  const [startDate, setStartDate] = useState<string>(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));

  useEffect(() => {
    void loadSiteData();
    if(!siteId)return;
    const refresh=()=>{if(document.visibilityState==='visible')void loadSiteData();};
    const interval=window.setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    const channel=supabase.channel('site-leads-'+String(siteId)).on('postgres_changes',{event:'INSERT',schema:'public',table:'leads',filter:'site_id=eq.'+String(siteId)},refresh).subscribe();
    return()=>{window.clearInterval(interval);window.removeEventListener('focus',refresh);void supabase.removeChannel(channel);};
  }, [siteId]);

  useEffect(() => {
    const controller=new AbortController();
    setAnalyticsData([]);setAnalyticsTotals(null);setAnalyticsError('');setAnalyticsThresholded(false);
    const propertyId=site?.ga4_property_id;
    if(!propertyId){setAnalyticsLoading(false);return;}
    if(!/^[0-9]{1,20}$/.test(propertyId)){setAnalyticsError('Enter the numeric GA4 Property ID, not the G- measurement ID.');setAnalyticsLoading(false);return;}
    setAnalyticsLoading(true);
    (async()=>{
      try{
        const {data:{session}}=await supabase.auth.getSession();
        if(!session)throw new Error('Please sign in to load analytics.');
        const response=await fetch('/api/analytics',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({propertyId,startDate,endDate})});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||'Unable to load GA4 reports.');
        if(!controller.signal.aborted){setAnalyticsData(result.rows);setAnalyticsTotals(result.totals);setAnalyticsZone(result.timeZone);setAnalyticsThresholded(result.thresholded);}
      }catch(error){if(!controller.signal.aborted)setAnalyticsError(error instanceof Error?error.message:'Unable to load GA4 reports.');}
      finally{if(!controller.signal.aborted)setAnalyticsLoading(false);}
    })();
    return()=>controller.abort();
  }, [site?.ga4_property_id,startDate,endDate]);



  const loadSiteData = async () => {
    if (!siteId) {
        // For demo purposes in this environment if no siteId is provided
        setLoading(false);
        return;
    }
    const { data: siteData } = await supabase.from('site_dashboard').select('*').eq('id', siteId).single();
    const { data: leadsData } = await supabase.from('leads').select('*').eq('site_id', siteId).eq('is_spam', false).order('created_at', { ascending: false }).order('id', { ascending: false });

    if (siteData) setSite(siteData);
    if (leadsData) {
      setLeads((leadsData as Lead[]).map(lead => {
        const data = lead.data || {};
        if (!lead.source?.startsWith('nextjs-') || data.fields) return lead;
        const metadata = new Set(['form_type', 'form_id', 'form_title', 'url', 'ip_address', 'user_agent']);
        const fields = Object.fromEntries(
          Object.entries(data).filter(([key]) => !metadata.has(key))
        );
        return { ...lead, data: { ...data, fields } };
      }));
    }
    setLoading(false);
  };

 // FUNCTION TO UPDATE SOURCE IN DATABASE
  const updateLeadSource = async (leadId: string) => {
    if (!tempSource.trim()) return;
    
    // Update local state
    setLeads(current => current.map(l => l.id === leadId ? { ...l, source: tempSource } : l));
    
    // Update Database
    const { error } = await supabase
      .from('leads')
      .update({ source: tempSource })
      .eq('id', leadId);

    if (error) {
      console.error("Error updating source:", error);
      alert("Failed to update source");
    }
    
    setEditingSourceId(null);
  };
  const updateLeadStatus = async (e: React.MouseEvent, leadId: string, newStatus: string) => {
    e.stopPropagation();
    setLeads(current => current.map(l => l.id === leadId ? { ...l, status: newStatus as any } : l));
    await supabase.from('leads').update({ status: newStatus }).eq('id', leadId);
  };

  const filteredLeads = useMemo(() => {
    return leads.filter(lead => {
      const leadDate = parseISO(lead.created_at);
      const isWithinRange = isWithinInterval(leadDate, {
        start: startOfDay(parseISO(startDate)),
        end: endOfDay(parseISO(endDate))
      });
      
      const statusMatch = showArchived ? lead.status === 'archived' : lead.status !== 'archived';
      return isWithinRange && statusMatch;
    });
  }, [leads, startDate, endDate, showArchived]);

  const stats = useMemo(() => {
    const activeOnly = leads.filter(l => l.status !== 'archived' && isWithinInterval(parseISO(l.created_at), {
      start: startOfDay(parseISO(startDate)),
      end: endOfDay(parseISO(endDate))
    }));

    const formLeads = activeOnly.filter(l => l.type === 'form');
    const callLeads = activeOnly.filter(l => l.type === 'call');
    
    const filteredAnalytics = analyticsData.filter(row => {
      const rowDate = parseISO(`${row.date.slice(0,4)}-${row.date.slice(4,6)}-${row.date.slice(6,8)}`);
      return isWithinInterval(rowDate, {
        start: startOfDay(parseISO(startDate)),
        end: endOfDay(parseISO(endDate))
      });
    });

    const totalVisitors = analyticsTotals?.organicUsers ?? 0;
    const convertedCount = activeOnly.filter(l => l.status === 'won').length;
    const conversionRate = analyticsTotals && analyticsTotals.sessions > 0 ? ((activeOnly.length / analyticsTotals.sessions) * 100).toFixed(2) : null;

    return {
      activeCount: activeOnly.length,
      formCount: formLeads.length,
      callCount: callLeads.length,
      totalVisitors,
      convertedCount,
      conversionRate,
      filteredAnalytics
    };
  }, [leads, site, analyticsData, analyticsTotals, startDate, endDate]);
        const handleCsvUpload = async (rows: any[]) => {
    if (!site) return;

    const leadsToInsert = rows.map(row => {
      // Map based on the accidental data removal snippet provided
      // Snip: First Name, Last Name, Gender, Phone Number, Email Address, Form Name (ID), Submission ID, Created At, User Agent, User IP, Referrer
      
      const formIdMatch = row["Form Name (ID)"]?.match(/\(([^)]+)\)/);
      const formId = formIdMatch ? formIdMatch[1] : (row["Submission ID"] || 'unknown');
      
      const fields: Record<string, any> = {};
      const metadataKeys = ["Form Name (ID)", "Submission ID", "Created At", "User ID", "User Agent", "User IP", "Referrer"];
      
      Object.keys(row).forEach(key => {
        if (!metadataKeys.includes(key) && row[key]) {
          fields[key.toLowerCase().replace(/\s+/g, '-')] = row[key];
        }
      });

      // Special handling to match the WordPress structure requested
      return {
        site_id: site.id,
        created_at: row["Created At"] ? new Date(row["Created At"]).toISOString() : new Date().toISOString(),
        type: 'form',
        source: 'CSV Recovery',
        status: 'new',
        data: {
          url: row["Referrer"] || false,
          fields: fields,
          form_id: formId,
          form_type: "Wordpress Recovery",
          form_title: row["Form Name (ID)"] || "Recovered Form",
          ip_address: row["User IP"] || '',
          user_agent: row["User Agent"] || ''
        }
      };
    });

    const { error } = await (supabase.from('leads').insert(leadsToInsert) as any);
    if (error) throw new Error(error.message);
    
    await loadSiteData();
  };

      
  // NEW: CSV Export Logic
  const handleExportLeads = () => {
    if (filteredLeads.length === 0 || !site) return;

    // Collect all dynamic fields
    const dynamicFields = new Set<string>();
    filteredLeads.forEach(lead => {
      if (lead.data?.fields) {
        Object.keys(lead.data.fields).forEach(key => dynamicFields.add(key));
      }
    });
    const dynamicFieldArray = Array.from(dynamicFields);

    // CSV Headers
    const headers = ['ID', 'Date', 'Type', 'Source', 'Status', 'Form ID', 'IP Address', 'URL', ...dynamicFieldArray];
    
    const csvContent = [
      headers.map(csvCell).join(','),
      ...filteredLeads.map(lead => {
        const row = [
          lead.id,
          `${format(parseISO(lead.created_at), 'yyyy-MM-dd HH:mm:ss')}`,
          lead.type,
          lead.source,
          lead.status,
          lead.data?.form_id || '',
          lead.data?.ip_address || '',
          lead.data?.url || '',
          ...dynamicFieldArray.map(fieldKey => {
            const val = lead.data?.fields?.[fieldKey];
            const stringVal = getFieldValue(val);
            return stringVal;
          })
        ];

        return row.map(csvCell).join(',');
      })
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `leads_${site.site_url.replace(/[^a-z0-9]/gi, '_')}_${format(new Date(), 'yyyyMMdd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) return (
    <div className="flex flex-col items-center justify-center min-h-[400px]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-900 dark:border-[#7954f7]"></div>
      <p className="mt-4 text-slate-500 font-medium">Fetching site data...</p>
    </div>
  );

  if (!site) return (
    <div className="text-center py-20">
      <p className="text-slate-600 text-lg">Site not found.</p>
      <Link href="/" className="mt-4 inline-block">
        <Button>Back to Dashboard</Button>
      </Link>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      {/* Header */}
          {isCsvModalOpen && (
        <CSVUploader
          onUpload={handleCsvUpload} 
          onClose={() => setIsCsvModalOpen(false)} 
        />
      )}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <Link href="/">
              <Button variant="ghost" size="sm" className="-ml-2">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Dashboard
              </Button>
            </Link>
          </div>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-900 dark:text-white transition-colors">
            {site.site_url}
          </h1>
          <p className="mt-1 flex items-center gap-2 text-slate-500 dark:text-slate-400 transition-colors">
            <Badge variant="secondary" className="font-mono">{site.id}</Badge>
            <span>Analytics & Lead Performance</span>
          </p>
        </div>

        <div className="relative">
             <Button 
   variant="success" 
             size="md" 
             className="w-full sm:w-auto"
             onClick={() => setIsCsvModalOpen(true)}
           >
             <FileSpreadsheet className="h-4 w-4 mr-2" />
             Recover Data via CSV
           </Button>
          <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-[#7954f7]/30 rounded-2xl shadow-sm p-1.5 flex items-center gap-1">
                       
            <div className="flex items-center gap-2 px-3">
              <CalendarIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className="text-slate-600 dark:text-slate-400">From</span>
                <input type="date" value={startDate} onChange={(e) => { if(!e.target.value)return;setStartDate(e.target.value);if(e.target.value>endDate)setEndDate(e.target.value); }} className="bg-transparent text-slate-900 dark:text-white focus:outline-none" />
                <ChevronRight className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                <span className="text-slate-600 dark:text-slate-400">To</span>
                <input type="date" value={endDate} onChange={(e) => { if(!e.target.value)return;setEndDate(e.target.value);if(e.target.value<startDate)setStartDate(e.target.value); }} className="bg-transparent text-slate-900 dark:text-white focus:outline-none" />
              </div>
            </div>
            <div className="h-8 w-px bg-slate-100 dark:bg-zinc-800 mx-1"></div>
            <Button variant="ghost" size="sm" className="text-blue-600 dark:text-violet-300" onClick={() => {
              setStartDate(format(startOfMonth(new Date()), "yyyy-MM-dd"));
              setEndDate(format(endOfMonth(new Date()), "yyyy-MM-dd"));
            }}>This Month</Button>
          </div>
        </div>
      </div>

      {canManage && <Card className="border-slate-200 bg-white dark:bg-zinc-950 dark:border-zinc-800">
        <details className="group"><summary className="flex cursor-pointer list-none items-center justify-between p-6"><div><h3 className="text-lg font-semibold">Connect this website</h3><p className="mt-1 text-sm text-slate-500">API key and connection instructions</p></div><ChevronRight className="h-5 w-5 transition-transform group-open:rotate-90"/></summary>
        <CardContent className="space-y-3 text-sm">
          <p><strong>Platform:</strong> {(site as any).platform || 'wordpress'}</p>
          <div className="flex flex-wrap items-center gap-3"><code className="max-w-full overflow-x-auto rounded bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-slate-200 px-3 py-2 text-xs">{site.api_key}</code><button className="rounded bg-slate-900 px-3 py-2 text-white" onClick={() => navigator.clipboard.writeText(site.api_key)}>Copy API Key</button></div>
          <p><strong>Custom Next.js endpoint:</strong> <code>POST /api/custom-lead</code> on your deployed CRM domain.</p>
          <p>Send <code>x-crm-api-key</code> as a request header and JSON <code>{'{"type":"form","source":"contact-form","data":{"fields":{"name":"Example","email":"test@example.com"}}}'}</code> from your server-side form handler.</p>
          <p className="text-slate-500">WordPress websites can keep using the connector plugin with this same API key.</p>
        </CardContent>
      </details></Card>}

      {canManage && (site as any).platform === 'webflow' && <WebflowSettings siteId={String(siteId)} />}
      <SiteEmailSettings siteId={String(siteId)} />
      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { label: 'Active Leads', value: stats.activeCount, sub: `${leads.length} total overall`, icon: FileText, color: 'text-blue-600' },
          { label: 'Form Leads', value: stats.formCount, sub: 'Contact submissions', icon: Pencil, color: 'text-purple-600' },
          { label: 'Call Leads', value: stats.callCount, sub: 'Phone tracking', icon: Phone, color: 'text-green-600' },
          { label: 'Converted', value: stats.convertedCount, sub: 'Leads converted in this period', icon: Trophy, color: 'text-emerald-600' },
          { label: 'Organic Traffic', value: analyticsLoading ? 'Loading...' : analyticsTotals ? stats.totalVisitors.toLocaleString() : 'Unavailable', sub: 'Organic Search active users', icon: Users, color: 'text-orange-600' },
          { label: 'Lead / session ratio', value: analyticsLoading ? 'Loading...' : stats.conversionRate !== null ? stats.conversionRate+'%' : 'Unavailable', sub: 'CRM active leads / GA4 sessions', icon: Percent, color: 'text-indigo-600' },
        ].map((m, i) => (
          <Card key={i} className="hover:border-slate-300 transition-all group">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-sm font-medium text-slate-500 dark:text-violet-300 uppercase tracking-wider">{m.label}</span>
              <div className={`p-2 rounded-lg bg-slate-50 dark:bg-transparent dark:group-hover:bg-[#7954f7] group-hover:bg-white transition-colors ${m.color} dark:text-white`}>
                <m.icon className="h-5 w-5" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold text-slate-900 dark:text-white tracking-tight">{m.value}</div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">{m.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Google Analytics (GA4)</CardTitle>{analyticsThresholded && <p className="mt-2 text-xs text-muted-foreground">Some data is limited by Google reporting thresholds.</p>}
                <CardDescription>All website traffic{analyticsTotals ? " · "+analyticsZone : ""}</CardDescription>
              </div>
              <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                <button onClick={() => setActiveTab('chart')} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${activeTab === 'chart' ? 'bg-white dark:bg-slate-900 shadow' : 'text-slate-500'}`}>Chart</button>
                <button onClick={() => setActiveTab('table')} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${activeTab === 'table' ? 'bg-white dark:bg-slate-900 shadow' : 'text-slate-500'}`}>Data</button>
              </div>
            </CardHeader>
            <CardContent>
              {analyticsLoading ? <p role="status" className="py-12 text-center text-sm text-muted-foreground">Loading real GA4 reports...</p> : analyticsError ? <p role="alert" className="py-8 text-sm text-red-600 dark:text-violet-300">{analyticsError}</p> : !analyticsTotals ? <p className="py-12 text-center text-sm text-muted-foreground">Add a numeric GA4 Property ID and configure service-account access to view real traffic.</p> : activeTab === 'chart' ? (
                <div className="h-80 w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={stats.filteredAnalytics}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="date" tickFormatter={(val) => `${val.slice(6,8)}/${val.slice(4,6)}`} tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
                      <YAxis tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                      <Area type="monotone" dataKey="users" stroke="#3b82f6" strokeWidth={3} fillOpacity={0.1} fill="#3b82f6" name="Active users" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="overflow-x-auto mt-4 rounded-2xl border border-slate-100 dark:border-slate-800 text-sm">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                      <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Users</th><th className="px-4 py-3">Sessions</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {stats.filteredAnalytics.map((row, idx) => (
                        <tr key={idx}><td className="px-4 py-3">{format(parseISO(`${row.date.slice(0, 4)}-${row.date.slice(4, 6)}-${row.date.slice(6, 8)}`), 'MMM dd, yyyy')}</td><td className="px-4 py-3">{row.users}</td><td className="px-4 py-3">{row.sessions}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-8">
          <Card>
            <CardHeader><CardTitle>Configuration</CardTitle></CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-500">GA4 Property ID</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{site.ga4_property_id || 'Not Set'}</Badge>
                    {canManage && !editingGa4 && <button type="button" className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-zinc-800" onClick={() => { setGa4Draft(site.ga4_property_id || ""); setGa4Message(""); setEditingGa4(true); }}>Edit</button>}
                  </div>
                </div>
                {editingGa4 && canManage && <form className="space-y-3" onSubmit={async e => {
                  e.preventDefault();
                  const value = ga4Draft.trim();
                  if (value && !/^[0-9]+$/.test(value)) { setGa4Message("Enter the numeric GA4 Property ID, not the G- measurement ID."); return; }
                  setGa4Saving(true); setGa4Message("");
                  try {
                    const { data, error } = await supabase.from('sites').update({ ga4_property_id: value || null }).eq('id', site.id).select('ga4_property_id').single();
                    if (error) throw error;
                    setSite(current => current ? { ...current, ga4_property_id: data.ga4_property_id } : current);
                    if (!value) setAnalyticsData([]);
                    setEditingGa4(false); setGa4Message("GA4 Property ID saved.");
                  } catch { setGa4Message("Unable to save. Check your admin access and try again."); }
                  finally { setGa4Saving(false); }
                }}>
                  <label className="block text-xs text-slate-500" htmlFor="ga4-property-id">Numeric property ID (leave blank to remove)</label>
                  <input id="ga4-property-id" inputMode="numeric" maxLength={30} value={ga4Draft} disabled={ga4Saving} onChange={e => setGa4Draft(e.target.value)} placeholder="123456789" className="w-full rounded-lg border bg-white px-3 py-2 text-sm dark:bg-zinc-900 dark:text-white" />
                  <div className="flex gap-2">
                    <button type="submit" disabled={ga4Saving} className="rounded-lg bg-[#7954f7] px-3 py-2 text-sm text-white hover:bg-[#6940e8] disabled:opacity-50">{ga4Saving ? 'Saving...' : 'Save'}</button>
                    <button type="button" disabled={ga4Saving} className="rounded-lg border px-3 py-2 text-sm" onClick={() => { setEditingGa4(false); setGa4Message(""); }}>Cancel</button>
                  </div>
                </form>}
                {ga4Message && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{ga4Message}</p>}
              </div>
            </CardContent>
          </Card>

          <Card className="bg-blue-50/50 border-blue-100 dark:bg-slate-900 dark:border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-blue-900 dark:text-violet-300 flex items-center gap-2">
                <Filter className="h-4 w-4" /> Quick Filter Status
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between bg-white dark:bg-zinc-950 p-3 rounded-2xl border border-blue-100 dark:border-zinc-800 shadow-sm">
                <span className="text-sm font-semibold">Show Archived Leads</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={showArchived} onChange={() => setShowArchived(!showArchived)} />
                  <div className="relative w-11 h-6 bg-slate-200 dark:bg-zinc-700 peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400 rounded-full peer peer-checked:bg-[#7954f7] after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5"></div>
                </label>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>


      {/* Leads List */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle>{showArchived ? 'Archived Leads' : 'Recent Active Leads'}</CardTitle>
            <CardDescription>
              Showing results from {format(parseISO(startDate), 'MMM dd')} to {format(parseISO(endDate), 'MMM dd, yyyy')}
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <div role="group" aria-label="Lead status" className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={!showArchived} onClick={() => setShowArchived(false)} className={!showArchived ? "rounded-lg bg-[#7954f7] px-3 py-2 text-sm text-white" : "rounded-lg border px-3 py-2 text-sm"}>Active Leads</button>
              <button type="button" aria-pressed={showArchived} onClick={() => setShowArchived(true)} className={showArchived ? "rounded-lg bg-[#7954f7] px-3 py-2 text-sm text-white" : "rounded-lg border px-3 py-2 text-sm"}>Archived Leads</button>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleExportLeads}
              className="flex"
            >
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
            <Badge variant={showArchived ? 'secondary' : 'primary'} className="px-4 py-1.5 uppercase tracking-wide">
              {filteredLeads.length} Total
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <LeadDataTable canSendMeetingLink={can('meetings', 'manage')} leads={filteredLeads} formatValue={getLeadDisplayValue} onArchive={updateLeadStatus} onSource={async (id, source) => {
            const {error}=await supabase.from('leads').update({source}).eq('id',id);
            if(error)throw error;
            setLeads(current=>current.map(lead=>lead.id===id?{...lead,source}:lead));
          }}/>
        </CardContent>
      </Card>

    </div>
  );
}