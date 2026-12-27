import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/moleculeCards";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/v1/", "/search?"] }, sitemap: `${siteUrl}/sitemap.xml` };
}
