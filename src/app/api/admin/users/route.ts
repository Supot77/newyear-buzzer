import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/admin-auth";
import { getAuthenticatedAdmin, requireAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("admins")
    .select("id, username, display_name, created_at")
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, admins: data });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      username?: unknown;
      displayName?: unknown;
      password?: unknown;
    };

    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return NextResponse.json({ ok: false, code: "INVALID_USERNAME" }, { status: 400 });
    }
    if (displayName.length < 1 || displayName.length > 32) {
      return NextResponse.json({ ok: false, code: "INVALID_DISPLAY_NAME" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ ok: false, code: "WEAK_PASSWORD" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("admins")
      .insert({
        username,
        display_name: displayName,
        password_hash: hashPassword(password),
      })
      .select("id, username, display_name, created_at")
      .single();

    if (error) {
      const status = error.code === "23505" ? 409 : 500;
      return NextResponse.json({ ok: false, code: error.code === "23505" ? "USERNAME_TAKEN" : "DB_ERROR", error: error.message }, { status });
    }

    return NextResponse.json({ ok: true, admin: data });
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const current = await getAuthenticatedAdmin();
  if (!current) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const adminId = searchParams.get("adminId");
  if (!adminId) return NextResponse.json({ ok: false, code: "MISSING_ADMIN_ID" }, { status: 400 });

  if (adminId === current.id) {
    return NextResponse.json({ ok: false, code: "CANNOT_DELETE_SELF" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("admins").delete().eq("id", adminId);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
