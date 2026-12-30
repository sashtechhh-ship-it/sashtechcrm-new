CREATE TABLE public.google_calendar_connection (
 id text PRIMARY KEY CHECK (id='shared'), email text NOT NULL, encrypted_token text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.google_oauth_states (
 state_hash text PRIMARY KEY, admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL
);
ALTER TABLE public.google_calendar_connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.google_calendar_connection,public.google_oauth_states FROM anon,authenticated;
GRANT ALL ON public.google_calendar_connection,public.google_oauth_states TO service_role;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS google_event_id text;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS meet_url text;
ALTER TABLE public.booking_requests ADD COLUMN IF NOT EXISTS calendar_status text NOT NULL DEFAULT 'pending';
