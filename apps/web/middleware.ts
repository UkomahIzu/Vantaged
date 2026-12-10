import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return supabaseResponse;
  }

  const { pathname } = request.nextUrl;

  const isOwnerProtected = pathname.startsWith("/owner");
  const isContractorProtected =
    pathname.startsWith("/contractor") && pathname !== "/contractor/login";

  if (!isOwnerProtected && !isContractorProtected) {
    return supabaseResponse;
  }

  const cookieName = isContractorProtected
    ? "sb-vantaged-contractor-auth"
    : "sb-vantaged-owner-auth";

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: {
      name: cookieName,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const portal = user?.app_metadata?.portal;

  if (isOwnerProtected && (!user || portal !== "owner")) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  if (isContractorProtected && (!user || portal !== "contractor")) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/contractor/login";
    return NextResponse.redirect(loginUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/owner/:path*",
    "/contractor/:path*",
  ],
};
