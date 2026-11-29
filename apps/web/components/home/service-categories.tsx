import {
  Hammer,
  Leaf,
  Paintbrush,
  PlugZap,
  Snowflake,
  SprayCan,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { categoriesUrl } from "../../lib/api";

interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  displayOrder: number;
  isFeatured?: boolean;
  hasCardImage?: boolean;
}

const categoryIconMap: Record<string, LucideIcon> = {
  zap: PlugZap,
  wrench: Wrench,
  "paint-roller": Paintbrush,
  "spray-can": SprayCan,
  leaf: Leaf,
  hammer: Hammer,
  snowflake: Snowflake,
  "house-wrench": Wrench,
};

const categoryImageBySlug: Readonly<Record<string, string>> = {
  eletricista: "/images/soravi-categoria-eletricista.webp",
  encanador: "/images/soravi-categoria-encanador.webp",
  pintor: "/images/soravi-categoria-pintor.webp",
  diarista: "/images/soravi-categoria-diarista.webp",
  jardineiro: "/images/soravi-categoria-jardineiro.webp",
  "montador-de-moveis": "/images/soravi-categoria-montador-moveis.webp",
  "climatizacao-e-ar-condicionado": "/images/soravi-categoria-climatizacao.webp",
  "reparos-e-manutencao-residencial":
    "/images/soravi-categoria-reparos-residenciais.webp",
};

function isServiceCategory(value: unknown): value is ServiceCategory {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<ServiceCategory>;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.slug === "string" &&
    (typeof candidate.description === "string" ||
      candidate.description === null) &&
    (typeof candidate.icon === "string" || candidate.icon === null) &&
    typeof candidate.displayOrder === "number" &&
    Number.isInteger(candidate.displayOrder)
  );
}

function resolveCategoryIcon(icon: string | null): LucideIcon {
  return icon ? (categoryIconMap[icon] ?? Wrench) : Wrench;
}

async function fetchServiceCategories(): Promise<ServiceCategory[] | null> {
  try {
    const response = await fetch(categoriesUrl, {
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    const payload: unknown = await response.json();

    return Array.isArray(payload) ? payload.filter(isServiceCategory) : null;
  } catch {
    return null;
  }
}

export async function ServiceCategories() {
  const categories = await fetchServiceCategories();
  const featured = categories ? (categories.some((item) => typeof item.isFeatured === "boolean") ? categories.filter((item) => item.isFeatured === true) : categories).slice(0, 8) : null;
  const hasCategories = Array.isArray(featured) && featured.length > 0;
  const isEmptyList = Array.isArray(featured) && featured.length === 0;

  return (
    <section
      aria-labelledby="service-categories-title"
      className="bg-white py-16 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-semibold text-blue-600">Categorias de serviços</p>
          <h2
            id="service-categories-title"
            className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
          >
            Encontre ajuda para diferentes necessidades
          </h2>
          <p className="mt-4 text-lg leading-8 text-slate-600">
            Conheça algumas categorias de serviços disponíveis.
          </p>
        </div>

        {hasCategories ? (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {featured.map(({ id, name, slug, description, icon, hasCardImage }) => {
              const Icon = resolveCategoryIcon(icon);
              const imageSrc = hasCardImage ? `${categoriesUrl}/${encodeURIComponent(id)}/card-image` : categoryImageBySlug[slug];

              return (
                <Link
                  key={id}
                  href={`/servicos/${encodeURIComponent(slug)}`}
                  className="group h-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-blue-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  aria-label={`Ver profissionais da categoria ${name}`}
                >
                  {imageSrc ? (
                    <div className="aspect-video bg-slate-100">
                      <Image
                        src={imageSrc}
                        unoptimized={Boolean(hasCardImage)}
                        alt={`Profissional de ${name} em atendimento`}
                        width={960}
                        height={540}
                        sizes="(max-width: 639px) calc((100vw - 2.75rem) / 2), (max-width: 1023px) calc(50vw - 2rem), (max-width: 1279px) calc(25vw - 1.75rem), 320px"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-video items-center justify-center bg-blue-50 text-blue-600">
                      <Icon aria-hidden="true" className="size-8" />
                    </div>
                  )}

                  <div className="p-3 sm:p-5">
                    <h3 className="text-sm font-semibold text-slate-950 group-hover:text-blue-700 sm:text-base">
                      {name}
                    </h3>
                    <p className="mt-2 text-xs leading-5 text-slate-600 sm:text-sm sm:leading-6">
                      {description ?? "Categoria disponível para sua solicitação."}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="mt-10 text-sm leading-6 text-slate-600">
            {isEmptyList
              ? "Nenhuma categoria em destaque no momento."
              : "As categorias estarão disponíveis em instantes."}
          </p>
        )}
        <div className="mt-8"><Link href="/categorias" className="inline-flex min-h-11 items-center rounded-xl border border-blue-600 px-5 py-3 font-semibold text-blue-700 hover:bg-blue-50">Ver todas as categorias</Link></div>
      </div>
    </section>
  );
}
