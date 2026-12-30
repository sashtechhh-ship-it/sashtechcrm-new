-- Apply once before deploying unread lead notifications. No leads are deleted.
BEGIN;
-- Backfill only at first installation; rerunning never marks new leads read.
DO $$ BEGIN
 IF to_regclass('public.lead_read_receipts') IS NULL THEN
CREATE TABLE public.lead_read_receipts (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,lead_id)
);
INSERT INTO public.lead_read_receipts(user_id,lead_id)
 SELECT p.id,l.id FROM public.profiles p JOIN public.leads l
 ON p.role='admin' OR EXISTS(SELECT 1 FROM public.user_site_access a WHERE a.user_id=p.id AND a.site_id=l.site_id)
 WHERE l.created_at < transaction_timestamp()
 ON CONFLICT DO NOTHING;
 END IF;
END $$;
ALTER TABLE public.lead_read_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_read_receipts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.lead_read_receipts TO authenticated;
GRANT ALL ON public.lead_read_receipts TO service_role;
DROP POLICY IF EXISTS own_lead_receipts_read ON public.lead_read_receipts;
CREATE POLICY own_lead_receipts_read ON public.lead_read_receipts FOR SELECT TO authenticated
 USING(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DROP POLICY IF EXISTS own_lead_receipts_insert ON public.lead_read_receipts;
CREATE POLICY own_lead_receipts_insert ON public.lead_read_receipts FOR INSERT TO authenticated
 WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime')
 AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='leads')
 THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.leads; END IF;
END $$;
COMMIT;
