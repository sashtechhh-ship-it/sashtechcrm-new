import {requireAdmin,rateLimit} from '@/lib/api-security';
import { NextResponse } from "next/server";

export const dynamic='force-dynamic';
export async function GET(req) {
 const a=await requireAdmin(req);if(a.error)return a.error;
 const limited=await rateLimit(a.db,'leadconnector:'+a.user.id,10);if(limited)return limited;
 if(!process.env.LEADCONNECTOR_API_KEY||!process.env.LOCATION_ID)return NextResponse.json({error:'Integration unavailable'},{status:503});
  let all = [];
  let page = 1;

  while (page <= 20) {
    const res = await fetch(
      `https://services.leadconnectorhq.com/contacts/?locationId=${process.env.LOCATION_ID}&limit=100&page=${page}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.LEADCONNECTOR_API_KEY}`,
          Version: "2021-07-28",
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(8000), cache: "no-store"
      }
    );

    const data = await res.json();
    if (!data.contacts?.length) break;

    all.push(...data.contacts);
    page++;
  }

  // Detect REAL form inquiries
  const inquiries = all.filter(c =>
    // Came from a web form
    c.attributionSource?.type === "FORM" ||
    c.attributionSource?.type === "WEBSITE" ||

    // Has form answers
    (c.customFields && Object.keys(c.customFields).length > 0) ||

    // Has form tags
    c.tags?.some(t => t.toLowerCase().includes("form"))
  );

  return NextResponse.json(inquiries);
}
