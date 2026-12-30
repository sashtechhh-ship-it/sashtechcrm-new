import {requirePermission} from '@/lib/api-security';
import { NextRequest, NextResponse } from "next/server";

export default async function handler(req: NextRequest, res:NextResponse) {
  const a=await requirePermission(req,'websites','manage');if(a.error)return a.error;
  try {
    const response = await fetch(
      "https://services.leadconnectorhq.com/forms/submissions",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${process.env.LEADCONNECTOR_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      const err = await response.text();
      return NextResponse.json({ error: err }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data, { status: 200 });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
