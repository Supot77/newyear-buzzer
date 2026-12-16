import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminToken,
  getAdminSecret,
  hashPassword,
  verifyPassword,
} from "@/lib/admin-auth";
import { getAuthenticatedAdmin } from "@/lib/route-auth";
import { getSupabaseAdmin } from "@/lib/supabase-server";

function setAdminCookie(res: NextResponse, token: string) {
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
}

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase.from("admins").select("id", { count: "exact", head: true });
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const needsSetup = (count ?? 0) === 0;
    if (needsSetup) {
      return NextResponse.json({ ok: false, needsSetup: true }, { status: 401 });
    }

    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ ok: false, needsSetup: false }, { status: 401 });
    }
    return NextResponse.json({ ok: true, needsSetup: false, admin });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "SERVER_ERROR" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      mode?: "login" | "setup";
      username?: unknown;
      displayName?: unknown;
      password?: unknown;
      setupPin?: unknown;
    };

    const supabase = getSupabaseAdmin();
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (body.mode === "setup") {
      const { count } = await supabase.from("admins").select("id", { count: "exact", head: true });
      if ((count ?? 0) > 0) {
        return NextResponse.json({ ok: false, code: "SETUP_ALREADY_DONE" }, { status: 409 });
      }

      const expectedPin = process.env.ADMIN_PIN;
      if (!expectedPin) {
        return NextResponse.json({ ok: false, code: "ADMIN_PIN_NOT_CONFIGURED" }, { status: 503 });
      }
      const pinInput = typeof body.setupPin === "string" ? body.setupPin : "";
      const a = Buffer.from(pinInput);
      const b = Buffer.from(expectedPin);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return NextResponse.json({ ok: false, code: "INVALID_PIN" }, { status: 401 });
      }

      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
        return NextResponse.json({ ok: false, code: "INVALID_USERNAME" }, { status: 400 });
      }
      if (displayName.length < 1 || displayName.length > 32) {
        return NextResponse.json({ ok: false, code: "INVALID_DISPLAY_NAME" }, { status: 400 });
      }
      if (password.length < 6) {
        return NextResponse.json({ ok: false, code: "WEAK_PASSWORD" }, { status: 400 });
      }

      const { data: created, error } = await supabase
        .from("admins")
        .insert({
          username,
          display_name: displayName,
          password_hash: hashPassword(password),
        })
        .select("id, username, display_name")
        .single();

      if (error || !created) {
        return NextResponse.json({ ok: false, error: error?.message || "CREATE_FAILED" }, { status: 500 });
      }

      const identity = { id: created.id, username: created.username, displayName: created.display_name };
      const res = NextResponse.json({ ok: true, admin: identity });
      setAdminCookie(res, createAdminToken(getAdminSecret(), identity));
      return res;
    }

    if (!username || !password) {
      return NextResponse.json({ ok: false, code: "MISSING_CREDENTIALS" }, { status: 400 });
    }

    const { data: row, error } = await supabase
      .from("admins")
      .select("id, username, display_name, password_hash")
      .eq("username", username)
      .maybeSingle();

    if (error || !row || !verifyPassword(password, row.password_hash)) {
      return NextResponse.json({ ok: false, code: "INVALID_CREDENTIALS" }, { status: 401 });
    }

    const identity = { id: row.id, username: row.username, displayName: row.display_name };
    const res = NextResponse.json({ ok: true, admin: identity });
    setAdminCookie(res, createAdminToken(getAdminSecret(), identity));
    return res;
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON" }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_COOKIE_NAME);
  return res;
}
