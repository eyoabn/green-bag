import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function POST() {
  try {
    const supabase = await createClient();
    const {error}=await supabase.auth.signOut({scope:"local"});
    if(error) return NextResponse.json({error:"Sign-out could not be confirmed. Please try again."},{status:503});
    return NextResponse.json({ success: true },{headers:{"Cache-Control":"private, no-store"}});
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to log out" }, { status: 500 });
  }
}
