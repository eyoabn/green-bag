import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

const PROTECTED_PREFIXES = ['/admin', '/teacher', '/dashboard', '/profile']

/** UUID v4 — Supabase PKCE recovery codes are UUIDs */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl

  // ── Intercept Supabase PKCE recovery codes on the wrong page ──────────────
  // Supabase sends ?code=<uuid> to the Site URL (often "/") when redirect_to
  // is not matched in its URL allowlist or the implicit flow falls back.
  // Redirect server-side before the page renders — no JS flash, no hash.
  const code = searchParams.get('code')
  if (
    code &&
    UUID_RE.test(code) &&
    pathname !== '/reset-password' &&
    !pathname.startsWith('/auth/')
  ) {
    const dest = request.nextUrl.clone()
    dest.pathname = '/reset-password'
    return NextResponse.redirect(dest, { status: 307 })
  }

  try {
    return await updateSession(request)
  } catch {
    const path = request.nextUrl.pathname
    if (path.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503 })
    }
    if (PROTECTED_PREFIXES.some((p) => path.startsWith(p))) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.searchParams.set('returnTo', path)
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for static assets:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - /images/ (local public images)
     */
    '/((?!_next/static|_next/image|favicon.ico|images/).*)',
  ],
}
