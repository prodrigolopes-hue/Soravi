import type { MetadataRoute } from "next";

import { categoriesUrl, parsePublicCategories } from "../lib/professional-discovery";

export const dynamic = "force-dynamic";
const SITE = "https://www.soravi.com.br";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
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
  return [...new Set(paths)].map((path) => ({ url: `${SITE}${path}` }));
}
