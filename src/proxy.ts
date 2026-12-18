import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

const PROTECTED_PREFIXES = ['/admin', '/teacher', '/dashboard', '/profile']

export async function proxy(request: NextRequest) {
  // If Supabase Auth redirected a PKCE recovery/confirmation code to "/" because
  // /reset-password wasn't matched in Redirect URLs, forward it to /reset-password.
  if (request.nextUrl.pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const dest = request.nextUrl.clone()
    dest.pathname = '/reset-password'
    return NextResponse.redirect(dest, 307)
  }

  try {
    return await updateSession(request)
  } catch {
    const pathname = request.nextUrl.pathname
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503 })
    }
    if (PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.searchParams.set('returnTo', pathname)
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
