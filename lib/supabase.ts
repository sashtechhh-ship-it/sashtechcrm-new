import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Site = {
  id: string;
  user_id: string;
  site_url: string;
  api_key: string;
  ga4_property_id: string | null;
  platform?: string | null;
  created_at: string;
};

export type Lead = {
  status: string;
  id: string;
  site_id: string;
  type: 'form' | 'call';
  source: string;
  data: Record<string, any>;
  created_at: string;
};

export type Traffic = {
  id: string;
  site_id: string;
  organic_visits: number;
  month: string;
  created_at: string;
};

export type Profile = {
  id: string;
  email: string;
  full_name?: string;
  role: 'admin' | 'user' | 'manager';
};
export type SiteStats = {
  site: Site;
  leads: Lead[];
  formCount: number;
  callCount: number;
  revenue: number;
};
