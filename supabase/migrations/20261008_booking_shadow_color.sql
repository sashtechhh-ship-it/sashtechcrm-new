ALTER TABLE public.booking_pages ADD COLUMN IF NOT EXISTS shadow_color text NOT NULL DEFAULT '#8051d8'
 CHECK (shadow_color ~ '^#[0-9a-fA-F]{6}$');