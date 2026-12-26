import { publicMolecules, siteUrl } from "@/lib/moleculeCards";
export async function GET(_request: Request, { params }: { params: Promise<{ sitemap: string }> }) {
  const { sitemap: file } = await params;
  if (!/^molecules-(0|[1-9]\d*)\.xml$/.test(file) || !Number.isSafeInteger(Number(file.slice(10, -4)))) return new Response("Not found", { status: 404 });
  try {
    const ids = await publicMolecules<number[]>(`/sitemap/${file.slice(10, -4)}`);
    if (!ids?.length) return new Response("Not found", { status: 404 });
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${ids.map(id => `<url><loc>${siteUrl}/molecules/${id}</loc></url>`).join("")}</urlset>`,
      { headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" } });
  } catch {
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
}
