import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function resolveCallbackBaseOrigin(request: NextRequest, requestUrl: URL): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (
    forwardedHost &&
    !forwardedHost.includes("localhost") &&
    !forwardedHost.includes("127.0.0.1")
  ) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured && (requestUrl.hostname === "localhost" || requestUrl.hostname === "127.0.0.1")) {
    return configured;
  }
  return configured && process.env.NODE_ENV === "production" ? configured : requestUrl.origin;
}

/**
 * Supabase Auth verification & PKCE callback route.
 * Supports both PKCE `code` exchange and `token_hash` + `type` email OTP verification,
 * preserving forwarded production origins behind Vercel reverse proxies.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const baseOrigin = resolveCallbackBaseOrigin(request, url);
  const { searchParams } = url;

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const nextParam = searchParams.get("next") || "/dashboard";
  const safeNext =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(
      `${baseOrigin}/sign-in?error=${encodeURIComponent("Supabase authentication is not configured.")}`
    );
  }

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      type: rawType as EmailOtpType,
      token_hash: tokenHash,
    });
    if (!error) {
      const target = rawType === "recovery" ? "/auth/reset-password" : safeNext;
      return NextResponse.redirect(`${baseOrigin}${target}`);
    }
    return NextResponse.redirect(
      `${baseOrigin}/sign-in?error=${encodeURIComponent(error.message)}`
    );
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${baseOrigin}${safeNext}`);
    }
    // If the user opened the confirmation email in a different browser/webview without the PKCE cookie,
    // Supabase has already confirmed their email before redirecting here; prompt a clean sign-in.
    const errLower = error.message.toLowerCase();
    if (
      (errLower.includes("code verifier") || errLower.includes("pkce")) &&
      safeNext !== "/auth/reset-password"
    ) {
      return NextResponse.redirect(
        `${baseOrigin}/sign-in?verified=1&next=${encodeURIComponent(safeNext)}`
      );
    }
    return NextResponse.redirect(
      `${baseOrigin}/sign-in?error=${encodeURIComponent(error.message)}`
    );
  }

  const errorDesc = searchParams.get("error_description") || searchParams.get("error");
  return NextResponse.redirect(
    `${baseOrigin}/sign-in?error=${encodeURIComponent(
      errorDesc || "Missing or invalid verification code."
    )}`
  );
}
