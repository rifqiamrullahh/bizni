import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BRANCH_COOKIE, TENANT_COOKIE } from "@/lib/auth/context";
import { STAFF_SESSION_COOKIE } from "@/lib/auth/staff-session";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  const requestedNext = request.nextUrl.searchParams.get("next");
  const next = requestedNext === "/staff-login" ? "/staff-login" : "/login";
  const response = NextResponse.redirect(new URL(next, request.nextUrl.origin), { status: 303 });
  response.cookies.delete(TENANT_COOKIE);
  response.cookies.delete(BRANCH_COOKIE);
  response.cookies.delete(STAFF_SESSION_COOKIE);
  return response;
}
