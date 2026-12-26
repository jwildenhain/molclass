import { publicMolecules, siteUrl } from "@/lib/moleculeCards";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const data = await publicMolecules<{ shards: number[] }>("/sitemap-index");
    if (!data) throw new Error("Registry unavailable");
    const urls = data.shards.map((i) => `${siteUrl}/molecules-${i}.xml`);
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<sitemap><loc>${url}</loc></sitemap>`).join("")}</sitemapindex>`,
      { headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" } });
  } catch {
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
}
