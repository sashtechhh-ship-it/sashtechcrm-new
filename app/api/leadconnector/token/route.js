import {requireAdmin} from '@/lib/api-security';
import {NextResponse} from 'next/server';
export const dynamic='force-dynamic';
export async function GET(req){const a=await requireAdmin(req);if(a.error)return a.error;return NextResponse.json({error:'Legacy token exchange disabled. Tokens must remain server-side.'},{status:410});}
