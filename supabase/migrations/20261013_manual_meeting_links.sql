-- Apply in Supabase SQL Editor before deploying the manual meeting-link flow.
-- Existing bookings/leads are preserved.
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_locked_at timestamptz;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_customer_sent_at timestamptz;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS manual_link_admin_sent_at timestamptz;
