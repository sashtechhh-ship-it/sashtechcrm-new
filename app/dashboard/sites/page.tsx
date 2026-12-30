'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { 
  Plus, Globe, Copy, Check, Trash2, Shield, 
  Search, ExternalLink, AlertTriangle, Key
} from 'lucide-react';
import { Site, supabase } from '@/lib/supabase';
import { Badge } from '@/components/ui/badge';
import { useDashboard } from '@/components/dashboard/dashboard-context';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

const Card = ({
  children,
  className = "",
}: {
  children?: React.ReactNode;
  className?: string;
}) => (
  <div
    className={`
      bg-white dark:bg-zinc-950
      rounded-2xl
      shadow-sm dark:shadow-none
      border border-slate-200 dark:border-zinc-800
      overflow-hidden
      transition-all duration-300
      ${className}
    `}
  >
    {children}
  </div>
);

export default function SitesPage() {
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const { can } = useDashboard();
  const isAdmin = can('websites', 'manage');
  const [searchTerm, setSearchTerm] = useState('');
  const [user, setUser] = useState<any>(null);

  const loadSites = useCallback(async (currUser: any) => {
    setLoading(true);
    try {
      // The database only returns websites this person may see.
      const { data } = await supabase.from('site_dashboard').select('*').order('created_at', { ascending: false });
      const sitesData: Site[] = data || [];
      setSites(sitesData);
    } catch (err) {
      console.error("Error loading sites:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user: u } }) => {
      if (u) {
        setUser(u);
        loadSites(u);
      }
    });
  }, [loadSites]);

  const copyToClipboard = (text: string, siteId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(siteId);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const deleteSite = async (siteId: string, url: string) => {
    if (!confirm(`Are you sure you want to delete ${url}? This action cannot be undone.`)) return;

    const { error } = await supabase
      .from('sites')
      .delete()
      .eq('id', siteId);

    if (!error) {
      if (user) loadSites(user);
    } else {
      alert(`Error deleting site: ${error.message}`);
    }
  };

  const filteredSites = sites.filter(s => 
    s.site_url.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 space-y-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900 dark:border-[#7954f7]"></div>
        <p className="text-slate-500 font-medium">Loading your site directory...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="flex items-center space-x-2 text-zinc-400 dark:text-[#58f3cca9] mb-1">
            <Globe className="h-5 w-5" />
            <span className="text-sm font-semibold uppercase tracking-wider">Inventory Management</span>
          </div>
          <h1 className="text-3xl font-semibold text-slate-900 dark:text-violet-300 tracking-tight">Connected Websites</h1>
          <p className="text-zinc-400 dark:text-white">
            {isAdmin ? 'Add websites, copy API keys and manage integrations.' : 'Websites you have access to.'}
          </p>
        </div>
        
       <div className="flex items-center space-x-3">
  <div className="relative w-full md:w-64">
    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-violet-300" />
    <input
      type="text"
      placeholder="Search sites..."
      value={searchTerm}
      onChange={(e) => setSearchTerm(e.target.value)}
      className="
        pl-9 pr-4 py-2.5
        bg-white dark:bg-zinc-950
        border border-slate-200 dark:border-[#7954f7]/30
        rounded-2xl
        text-sm
        text-slate-900 dark:text-white
        shadow-sm
        focus:outline-none focus:ring-2 focus:ring-[#7954f7] focus:border-transparent
        placeholder-slate-400 dark:placeholder-[#7954f7]/60
        transition-colors duration-300
        w-full
      "
    />
  </div>

  {isAdmin && (
    <Link
    href={'/dashboard/sites/new'}
      className="
        inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-[#7954f7]/40 border border-slate-200 dark:border-[#7954f7]/30 text-slate-700 dark:text-violet-300 hover:bg-slate-50 dark:hover:bg-[#7954f7]/10 
        shadow-lg shadow-[#000] dark:shadow-[#7954f7/10]
      "
    >
      <Plus className="h-4 w-4" />
      <span>Add Site</span>
    </Link>
  )}
</div>

      </header>

      {sites.length === 0 ? (
       <Card className="flex flex-col items-center justify-center py-24 text-center">
  <div className="p-6 bg-slate-50 dark:bg-zinc-900 rounded-full mb-6 border border-slate-100 dark:border-zinc-800">
    <Globe className="h-12 w-12 text-slate-300 dark:text-violet-300/70" />
  </div>

  <h3 className="text-2xl font-semibold text-slate-800 dark:text-white mb-2 tracking-tight">
    No Sites Found
  </h3>

  <p className="text-slate-500 dark:text-slate-400 max-w-sm mb-8 font-medium">
    {isAdmin
      ? "Your directory is currently empty. Start by onboarding a new website."
      : "You don't have access to any sites yet. Please request permission from your administrator."}
  </p>

  {isAdmin && (
    <button className="
      px-8 py-3
      bg-[#7954f7] dark:bg-[#7954f7]
      text-white dark:text-black
      rounded-2xl font-semibold
      hover:bg-[#6940e8] dark:hover:bg-[#7954f7]/90
      transition-all
      shadow-lg shadow-indigo-100 dark:shadow-black/40
    ">
      Onboard First Site
    </button>
  )}
</Card>

      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredSites.map((site) => (
            <Card key={site.id} className="
    group
    hover:border-[#7954f7] dark:hover:border-[#7954f7]/50
    hover:shadow-xl hover:shadow-indigo-500/5
    dark:hover:shadow-[#7954f7]/10
    transition-all duration-300
  ">
              <div className="p-6 space-y-6">
                <div className="flex items-start justify-between">
                  <div className="space-y-1 overflow-hidden">
                    <h3 className="text-lg font-semibold
  text-slate-900 dark:text-white
  truncate
  group-hover:text-[#7954f7] dark:group-hover:text-[#7954f7]
  transition-colors">
                      {site.site_url}
                    </h3>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">
                      Added {new Date(site.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  {isAdmin && (
                    <button 
                      onClick={() => deleteSite(site.id, site.site_url)}
                      className="p-2
    text-slate-300 dark:text-slate-500
    hover:text-red-600
    hover:bg-red-50 dark:hover:bg-red-500/10
    rounded-lg
    transition-all
    border border-transparent hover:border-red-100 dark:hover:border-red-500/30
    shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest flex items-center">
                      <Key className="h-3 w-3 mr-1" /> API Secret Key
                    </label>
                    <div className="flex items-center space-x-2">
                      <div className="flex-1
  bg-slate-50 dark:bg-zinc-900
  border border-slate-100 dark:border-zinc-800
  px-3 py-2
  rounded-2xl
  font-mono text-[10px]
  text-slate-500 dark:text-slate-300
  truncate select-all">
                        {site.api_key}
                      </div>
                      <button
                        onClick={() => copyToClipboard(site.api_key, site.id)}
                        className=" p-2
    bg-white dark:bg-zinc-950
    border border-slate-200 dark:border-[#7954f7]/30
    rounded-2xl
    hover:bg-indigo-50 dark:hover:bg-[#7954f7]/10
    hover:text-[#7954f7] dark:hover:text-[#7954f7]
    transition-all shrink-0"
                      >
                        {copiedKey === site.id ? (
                          <Check className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3 bg-slate-50 dark:bg-zinc-900 rounded-2xl border border-slate-100 dark:border-zinc-800">
                      <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest mb-1 flex items-center">
                        <ExternalLink className="h-2.5 w-2.5 mr-0.5" /> Platform
                      </p>
                      <p className="text-sm font-semibold text-slate-700 dark:text-white">{({wordpress:'WordPress',nextjs:'Next.js',webflow:'Webflow',other:'Custom'} as Record<string,string>)[site.platform||'other']||'Custom'}</p>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest mb-1 flex items-center">
                        <Shield className="h-2.5 w-2.5 mr-0.5" /> Status
                      </p>
                      <div className="flex items-center text-emerald-600 font-semibold text-sm">
                        <div className="w-1.5 h-1.5 bg-[#7954f7] rounded-full mr-1.5 animate-pulse"></div>
                        Active
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  {site.ga4_property_id && (
                  <div className="flex items-center justify-between pb-2">
                    <span className="text-sm text-slate-600 dark:text-slate-400">GA4 Connected</span>
                    <Badge variant="secondary">Yes</Badge>
                  </div>
                )}
                <Link href={`/dashboard/sites/${site.id}`} className='inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-[#7954f7]/40 border border-slate-200 dark:border-[#7954f7]/30 text-slate-700 dark:text-violet-300 hover:bg-slate-50 dark:hover:bg-[#7954f7]/10 w-full'>
                  {/* <Button variant="outline" className="w-full"> */}
                    View Details
                  {/* </Button> */}
                </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
