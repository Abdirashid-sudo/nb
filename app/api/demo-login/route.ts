import { NextResponse } from "next/server";
import { DEMO_COOKIE, demoAccountById } from "@/lib/demo-auth";
import { isDemoMode, safeNextPath } from "@/lib/supabase-config";

export async function POST(req: Request) {
  if (!isDemoMode) {
    return NextResponse.json({ error: "Demo mode is disabled." }, { status: 404 });
  }

  const form = await req.formData();
  const account = demoAccountById(String(form.get("account") || ""));
  const next = safeNextPath(String(form.get("next") || "/app"));

  if (!account) {
    return NextResponse.redirect(new URL("/login?demo=unknown", req.url), 303);
  }

  const res = NextResponse.redirect(new URL(next, req.url), 303);
  res.cookies.set(DEMO_COOKIE, account.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return res;
}
