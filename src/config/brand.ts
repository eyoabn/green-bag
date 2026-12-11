/**
 * Single Brand Configuration — Update company name, tagline, and contacts here.
 * Admin Settings (/admin/settings -> /api/settings) can still override runtime values.
 */
export const BRAND_CONFIG = {
  shortName: "Green Packaging",
  companyName: "Green Packaging Ethiopia",
  amharicTagline: "አረንጓዴ የወረቀት ዉጤቶች ማምረቻ",
  subtitle: "Corrugated Boxes, Safety Boxes & Paper Bags",
  contactPhone: "+251 911 234 567",
  contactPhoneHref: "tel:+251911234567",
  contactEmail: "hello@greenpack.et",
  address: "Bole Sub-City, Woreda 03, Addis Ababa, Ethiopia",
  hours: "Mon–Sat · 8:30–17:30",
} as const;

export const BRAND_ART = {
  mark: "/images/workshop-mark.svg",
  banner: "/images/workshop-banner.webp",
  share: "/images/workshop-share.jpg",
  bannerAlt: "Green Packaging, Addis Ababa. The workshop’s bag-and-tree emblem above the original Green Paper Production, Conversion and Sells Partnership sign.",
} as const;

// A previously saved CMS form included the old stock preset even when the
// owner never chose a picture. A fresh selection (including that stock photo) wins.
export function savedHeroArt(value: unknown, artworkVersion: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (!artworkVersion && value === "/images/photo_3_2026-09-05_00-36-02.jpg") return undefined;
  return value;
}
