-- Run ONLY in your own Supabase SQL Editor after creating your login user.
-- Replace the email with the exact email you used to sign in.
-- This SQL grants admin to that existing authenticated account only.
INSERT INTO public.profiles (id, email, role)
SELECT id, email, 'admin' FROM auth.users
WHERE lower(email) = lower('YOUR_LOGIN_EMAIL_HERE')
ON CONFLICT (id) DO UPDATE SET role = 'admin';

-- If your profiles table does not use auth.users.id as its id,
-- inspect your table schema before running this qusery.
