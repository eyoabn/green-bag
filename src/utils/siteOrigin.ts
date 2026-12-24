/** Auth email destinations only come from deployment configuration. */
export function trustedSiteOrigin(): string | null {
  // 1. Explicit canonical URL always wins (set this in Vercel env vars for production)
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) {
    const url = new URL(explicit);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
      throw new Error('Configure a trusted HTTPS storefront URL in NEXT_PUBLIC_SITE_URL.');
    }
    return url.origin;
  }

  // 2. Vercel production deployment URL (set automatically by Vercel)
  if (process.env.VERCEL_ENV === 'production') {
    const prodUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
    if (prodUrl) return `https://${prodUrl}`;
  }

  // 3. Vercel preview/branch deployment URL
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  // 4. Local development fallback
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:3000';
  }

  return null;
}
