-- SEO Dashboard Database Schema
-- 
-- 1. New Tables
--    - sites: Store client WordPress sites with API keys and GA4 integration
--    - leads: Track form submissions and phone calls from client sites
--    - traffic: Store monthly organic traffic data from GA4
-- 
-- 2. Security
--    - RLS enabled on all tables
--    - Users can only access their own sites and related data

CREATE TABLE IF NOT EXISTS sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  site_url text NOT NULL,
  api_key text UNIQUE NOT NULL,
  ga4_property_id text,
  lead_value numeric DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid REFERENCES sites(id) ON DELETE CASCADE NOT NULL,
  type text NOT NULL CHECK (type IN ('form', 'call')),
  source text DEFAULT 'organic',
  data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS traffic (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid REFERENCES sites(id) ON DELETE CASCADE NOT NULL,
  organic_visits integer DEFAULT 0,
  month date NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(site_id, month)
);

ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE traffic ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own sites"
  ON sites FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own sites"
  ON sites FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own sites"
  ON sites FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own sites"
  ON sites FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view leads for own sites"
  ON leads FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = leads.site_id
      AND sites.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can view traffic for own sites"
  ON traffic FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = traffic.site_id
      AND sites.user_id = auth.uid()
    )
  );

CREATE INDEX IF NOT EXISTS idx_sites_user_id ON sites(user_id);
CREATE INDEX IF NOT EXISTS idx_sites_api_key ON sites(api_key);
CREATE INDEX IF NOT EXISTS idx_leads_site_id ON leads(site_id);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_traffic_site_id ON traffic(site_id);
CREATE INDEX IF NOT EXISTS idx_traffic_month ON traffic(month);