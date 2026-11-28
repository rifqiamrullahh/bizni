import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BRANCH_COOKIE, TENANT_COOKIE } from "@/lib/auth/context";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  const response = NextResponse.redirect(new URL("/login", request.nextUrl.origin), { status: 303 });
  response.cookies.delete(TENANT_COOKIE);
  response.cookies.delete(BRANCH_COOKIE);
  return response;
}
