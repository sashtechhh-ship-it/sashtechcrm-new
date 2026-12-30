import {requirePermission,readJson,rateLimit} from '@/lib/api-security';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';

export async function POST(req: NextRequest) {
  const a=await requirePermission(req,'websites','manage');if(a.error)return a.error;
  const limited=await rateLimit(a.db!,'site-create:'+a.user!.id,10);if(limited)return limited;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
    const supabase = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: auth, error: authError } = await supabase.auth.getUser(token);
    if (authError || !auth.user) return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    const { site_url, ga4_property_id, platform } = await readJson(req,8192);
    if (typeof site_url !== 'string' || !/^https?:\/\//.test(site_url)) return NextResponse.json({ error: 'Valid website URL required' }, { status: 400 });
    const parsedUrl=new URL(site_url);
    if(!['http:','https:'].includes(parsedUrl.protocol)||parsedUrl.username||parsedUrl.password||site_url.length>2000||(ga4_property_id&&!/^[0-9]{1,20}$/.test(ga4_property_id)))return NextResponse.json({error:'Invalid website settings'},{status:400});
    const selectedPlatform = ['wordpress', 'nextjs', 'webflow', 'other'].includes(platform) ? platform : 'other';
    const apiKey = randomBytes(32).toString('hex');
    const { data, error } = await supabase.from('sites').insert({
      user_id: auth.user.id, site_url, api_key: apiKey,
      platform: selectedPlatform,
      ga4_property_id: ga4_property_id || null,
    }).select().single();
    if (error) return NextResponse.json({ error: 'Unable to create website' }, { status: 400 });
    return NextResponse.json({ site: data }, { status: 201 });
  } catch { return NextResponse.json({ error: 'Unable to create site' }, { status: 500 }); }
}
