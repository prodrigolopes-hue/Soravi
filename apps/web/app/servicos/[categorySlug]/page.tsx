import type { Metadata } from "next";

import { CategoryProfessionalsPage } from "../../../components/discovery/category-professionals-page";
import { categoriesUrl, parsePublicCategories } from "../../../lib/professional-discovery";

export async function generateMetadata({ params }: { params: Promise<{ categorySlug: string }> }): Promise<Metadata> {
  const { categorySlug } = await params;
  try {
    const response = await fetch(categoriesUrl, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    const categories = response.ok ? parsePublicCategories(await response.json()) : null;
    const category = categories?.find((item) => item.slug === categorySlug);
    if (category) return { title: `${category.name} | Profissionais na Soravi`, description: `Conheça profissionais na categoria ${category.name} e encontre ajuda para o serviço que precisa.` };
  } catch {
    // Retain neutral metadata when the category service is temporarily unavailable.
  }
  return { title: "Profissionais por categoria | Soravi", description: "Conheça profissionais disponíveis por categoria na Soravi." };
}

export default async function CategoryProfessionalsRoute({ params }: { params: Promise<{ categorySlug: string }> }) {
  const { categorySlug } = await params;
  return <CategoryProfessionalsPage categorySlug={categorySlug} />;
}
