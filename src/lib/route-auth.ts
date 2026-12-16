import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, getAdminSecret, parseAdminToken, type AdminIdentity } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";

export async function getAuthenticatedAdmin(): Promise<AdminIdentity | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const parsed = parseAdminToken(token, getAdminSecret());
  if (!parsed) return null;

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("admins")
    .select("id, username, display_name")
    .eq("id", parsed.id)
    .maybeSingle();

  if (!data) return null;
  return {
    id: data.id,
    username: data.username,
    displayName: data.display_name,
  };
}

export async function requireAdmin(): Promise<NextResponse | null> {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }
  return null;
}
