-- Run in the CRM Supabase SQL Editor after the admin access migration.
CREATE TABLE public.booking_pages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
 description text NOT NULL DEFAULT '',
 logo_url text NOT NULL DEFAULT '',
 duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
 time_zone text NOT NULL DEFAULT 'UTC',
 show_timezone boolean NOT NULL DEFAULT true,
 slots jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(slots) = 'array'),
 published boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.booking_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 page_id uuid NOT NULL REFERENCES public.booking_pages(id) ON DELETE CASCADE,
 starts_at timestamptz NOT NULL,
 email text NOT NULL,
 lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
 email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending','sent','failed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(page_id, starts_at)
);
ALTER TABLE public.booking_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage booking pages" ON public.booking_pages FOR ALL TO authenticated
 USING ((SELECT public.is_crm_admin())) WITH CHECK ((SELECT public.is_crm_admin()));
CREATE POLICY "Admins read booking requests" ON public.booking_requests FOR SELECT TO authenticated
 USING ((SELECT public.is_crm_admin()));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.booking_pages TO authenticated;
GRANT SELECT ON public.booking_requests TO authenticated;
CREATE OR REPLACE FUNCTION public.submit_booking(
 p_page_id uuid, p_starts_at timestamptz, p_name text, p_email text, p_notes text, p_time_zone text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE page public.booking_pages; new_lead uuid; new_booking uuid;
BEGIN
 SELECT * INTO page FROM public.booking_pages WHERE id=p_page_id AND published=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking page unavailable'; END IF;
 IF p_starts_at <= now() OR p_starts_at>now()+interval '60 days'
 OR extract(isodow FROM p_starts_at AT TIME ZONE page.time_zone) NOT BETWEEN 1 AND 5
 OR (p_starts_at AT TIME ZONE page.time_zone)::time < time '09:00'
 OR ((p_starts_at AT TIME ZONE page.time_zone) + make_interval(mins=>page.duration_minutes)) > date_trunc('day',p_starts_at AT TIME ZONE page.time_zone) + interval '21 hours'
 OR (p_starts_at AT TIME ZONE page.time_zone)::time >= time '21:00'
 OR extract(second FROM p_starts_at) <> 0
 OR mod((extract(hour FROM p_starts_at AT TIME ZONE page.time_zone)::integer*60+extract(minute FROM p_starts_at AT TIME ZONE page.time_zone)::integer)-540,page.duration_minutes)<>0
 THEN RAISE EXCEPTION 'Slot unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_requests WHERE page_id=p_page_id AND starts_at=p_starts_at) THEN
  RAISE EXCEPTION 'Slot unavailable';
 END IF;
 IF (SELECT count(*) FROM public.booking_requests WHERE page_id=p_page_id AND email=p_email AND created_at>now()-interval '1 hour') >= 5 THEN
  RAISE EXCEPTION 'Too many requests';
 END IF;
 INSERT INTO public.leads(site_id,type,source,data) VALUES (
  page.site_id,'form','crm-schedule-form',
  jsonb_build_object('form_type','schedule','form_title',page.title,'fields',
   jsonb_build_object('name',p_name,'email',p_email,'message',p_notes,'meeting',page.title,'startsAt',p_starts_at,'timeZone',p_time_zone,'durationMinutes',page.duration_minutes))
 ) RETURNING id INTO new_lead;
 INSERT INTO public.booking_requests(page_id,starts_at,email,lead_id)
 VALUES(p_page_id,p_starts_at,p_email,new_lead) RETURNING id INTO new_booking;
 RETURN new_booking;
END; $$;
REVOKE ALL ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_booking(uuid,timestamptz,text,text,text,text) TO service_role;
