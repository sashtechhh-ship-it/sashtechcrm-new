import {leadPageUrl} from '@/lib/page-url';
import {readJson,rateLimit} from '@/lib/api-security';
import { NextRequest, NextResponse, after } from 'next/server';
import {forwardedVisitor,locateLead,visitorColumns} from '@/lib/visitor';
import { timingSafeEqual } from 'crypto';
import { serverSupabase } from '@/lib/server-supabase';
export async function POST(req: NextRequest) {
  try {
    const db = serverSupabase();
    if (!db) return NextResponse.json({ error: 'Server database secret is not configured' }, { status: 503 });
    if (Number(req.headers.get('content-length') || 0) > 32768) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    const body = await readJson(req);
    const apiKey = req.headers.get('x-crm-api-key') || body.api_key;
    if (typeof apiKey !== 'string' || !/^[a-f0-9]{64}$/.test(apiKey)) return NextResponse.json({ error: 'Invalid API key' }, { status: 401 });
    const { data: site, error } = await db.from('sites').select('id,api_key').eq('api_key', apiKey).maybeSingle();
    if (error || !site || !timingSafeEqual(Buffer.from(apiKey), Buffer.from(site.api_key))) return NextResponse.json({ error: 'Invalid API key' }, { status: 401 });
    const limited=await rateLimit(db,'lead:'+site.id,120);if(limited)return limited;
    const type = body.type === 'call' ? 'call' : 'form';
    const source = typeof body.source === 'string' ? body.source.slice(0, 100) : 'custom-website';
    const data = body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 16000) return NextResponse.json({ error: 'Valid form data required' }, { status: 400 });
    const pageUrl=leadPageUrl(data);if(pageUrl)data.url=pageUrl;
    // The visitor's IP is the one the website forwards (header, field or form metadata),
    // never this request's own address, which belongs to the website's server.
    const visitor=forwardedVisitor(req,body,data);
    const { data: lead, error: insertError } = await db.from('leads').insert({ site_id: site.id, type, source, data, ...visitorColumns(visitor) }).select('id').single();
    if (insertError) return NextResponse.json({ error: 'Unable to save lead' }, { status: 500 });
    if (visitor.ip) after(()=>locateLead(db,lead.id,visitor));
    return NextResponse.json({ success: true, lead_id: lead.id }, { status: 201 });
  } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
}
