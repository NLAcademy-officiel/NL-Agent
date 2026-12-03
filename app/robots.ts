import type { MetadataRoute } from "next";

const BASE_URL = "https://nl-agent.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/auth/", "/dashboard/", "/onboarding/"],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
