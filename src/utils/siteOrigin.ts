/** Auth email destinations only come from deployment configuration. */
export function trustedSiteOrigin(): string | null {
  const host=process.env.VERCEL_ENV==='production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL : process.env.VERCEL_URL;
  const configured=process.env.NEXT_PUBLIC_SITE_URL?.trim() || (host && `https://${host}`) || (process.env.NODE_ENV==='development' && 'http://localhost:3000');
  if(!configured)return null;
  const url=new URL(configured);
  if(url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('Configure a trusted HTTPS storefront URL.');
  return url.origin;
}
