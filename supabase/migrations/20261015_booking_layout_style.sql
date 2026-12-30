-- Existing booking pages retain the horizontal layout.
BEGIN;
ALTER TABLE public.booking_pages
 ADD COLUMN IF NOT EXISTS layout_style text NOT NULL DEFAULT 'horizontal'
 CHECK (layout_style IN ('horizontal', 'vertical'));
COMMIT;
