import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, demoAccountById } from "@/lib/demo-auth";
import { isDemoMode, isSupabaseConfigured } from "@/lib/supabase-config";

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isApp = path.startsWith("/app");
  const isLogin = path === "/login";

  // Opt-in local demo auth: cookie set by /api/demo-login.
  if (isDemoMode) {
    const account = demoAccountById(req.cookies.get(DEMO_COOKIE)?.value);
    if (isApp && !account) {
      const login = req.nextUrl.clone();
      login.pathname = "/login";
      login.searchParams.set("next", path);
      return NextResponse.redirect(login);
    }
    if (isLogin && account) {
      const app = req.nextUrl.clone();
      app.pathname = "/app";
      app.search = "";
      return NextResponse.redirect(app);
    }
    return NextResponse.next();
  }

  // Without Supabase keys the middleware is a pass-through;
  // route layouts render a setup notice instead.
  if (!isSupabaseConfigured) return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isApp && !user) {
    const login = req.nextUrl.clone();
    login.pathname = "/login";
    login.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(login);
  }
  if (isLogin && user) {
    const app = req.nextUrl.clone();
    app.pathname = "/app";
    app.search = "";
    return NextResponse.redirect(app);
  }
  return res;
}

export const config = {
  matcher: ["/app/:path*", "/login"],
};
