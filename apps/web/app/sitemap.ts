import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import { categoriesUrl, parsePublicCategories } from "../lib/professional-discovery";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host")?.split(":")[0].toLowerCase() ?? "";
  const production = host === "www.soravi.com.br" || host === "soravi.com.br";
  const preview = host === "staging.soravi.com.br" || /^[a-z0-9-]+\.vercel\.app$/u.test(host);
  if (!production && !preview) return [];
  const site = production ? "https://www.soravi.com.br" : `https://${host}`;
  const paths = ["/", "/categorias", "/cadastro/profissional"];
  try {
    const response = await fetch(categoriesUrl, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    const categories = response.ok ? parsePublicCategories(await response.json()) : null;
    for (const category of categories ?? []) {
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(category.slug)) paths.push(`/servicos/${category.slug}`);
    }
  } catch {
    // Keep the main public pages available if the category service is temporarily unavailable.
  }
  return [...new Set(paths)].map((path) => ({ url: `${site}${path}` }));
}

