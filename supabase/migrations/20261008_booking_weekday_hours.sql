-- Run after the booking pages migration to enable weekday 9 AM–9 PM schedules.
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
