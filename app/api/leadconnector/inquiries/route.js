import {requireAdmin,rateLimit} from '@/lib/api-security';
import { NextResponse } from "next/server";

export const dynamic='force-dynamic';
export async function GET(req) {
 const a=await requireAdmin(req);if(a.error)return a.error;
 const limited=await rateLimit(a.db,'leadconnector:'+a.user.id,10);if(limited)return limited;
 if(!process.env.LEADCONNECTOR_API_KEY||!process.env.LOCATION_ID)return NextResponse.json({error:'Integration unavailable'},{status:503});
  let allContacts = [];
  let page = 1;

  while (page <= 20) {
    const res = await fetch(
      `https://services.leadconnectorhq.com/contacts/?locationId=${process.env.LOCATION_ID}&limit=100&page=${page}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.LEADCONNECTOR_API_KEY}`,
          Version: "2021-07-28",
        },
        signal: AbortSignal.timeout(8000), cache: "no-store",
      }
    );

    const data = await res.json();
    if (!data.contacts?.length) break;

    allContacts.push(...data.contacts);
    page++;
  }

  // OPTIONAL: filter contacts that likely came from forms
  const inquiries = allContacts.filter(c =>
    (c.tags && c.tags.length > 0) ||
    (c.customFields && Object.keys(c.customFields).length > 0)
  );

  return NextResponse.json(inquiries);
}
