import type { MetadataRoute } from "next";

const BASE_URL = "https://nl-agent.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: BASE_URL,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${BASE_URL}/presentation`,
      changeFrequency: "monthly",
      priority: 0.9,
    },
  ];
}
