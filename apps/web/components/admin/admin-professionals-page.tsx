"use client";

import { Loader2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { adminProfessionalsUrl } from "../../lib/api";
import { ManageableAdminUserStatus } from "../../lib/admin-user-status";
import { useAuth } from "../auth/auth-provider";
import { AdminBackLink } from "./admin-back-link";
import { AdminUserStatusAction } from "./admin-user-status-action";
import { AdminProfessionalVerificationAction } from "./admin-professional-verification-action";
import { professionalPendingActions } from "./professional-pending-actions";

const PAGE_SIZE = 20;

const knownVerificationStatusValues = ["NOT_STARTED", "PENDING", "APPROVED", "REJECTED"] as const;

type KnownVerificationStatus = (typeof knownVerificationStatusValues)[number];

interface AdminProfessionalProfile {
  id: string;
  displayName: string;
  professionalTitle: string | null;
  serviceArea: string | null;
  bio: string | null;
  reviewDetailsAvailable: boolean;
  verificationStatus: string;
  reviewedAt: string | null;
  reviewNotes: string | null;
  isAvailable: boolean;
  identityVerification: { id: string; status: string; result: string } | null;
  categories: Array<{ id: string; name: string; isActive: boolean }> | null;
}

interface AdminProfessional {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  professionalProfile: AdminProfessionalProfile;
}

interface AdminProfessionalsPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface AdminProfessionalsApiResponse {
  items: AdminProfessional[];
  pagination: AdminProfessionalsPagination;
}

type RequestState =
  | "idle"
  | "loading"
  | "success"
  | "empty"
  | "error"
  | "unauthorized"
  | "forbidden";

function formatCategories(categories: AdminProfessionalProfile["categories"]): string {
  if (categories === null) return "Indisponíveis";
  return categories.length ? categories.map((category) => `${category.name}${category.isActive ? "" : " (inativa)"}`).join(", ") : "Nenhuma vinculada";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1;
}

function isKnownVerificationStatus(value: string): value is KnownVerificationStatus {
  return (knownVerificationStatusValues as readonly string[]).includes(value);
}

function parseAdminProfessionalProfile(value: unknown): AdminProfessionalProfile | null {
  if (!isRecord(value)) {
    return null;
  }

  const candidate: Partial<AdminProfessionalProfile> = value;

  if (
    typeof candidate.id !== "string" ||
    typeof candidate.displayName !== "string" ||
    typeof candidate.verificationStatus !== "string" ||
    !isNullableString(candidate.reviewedAt) ||
    !isNullableString(candidate.reviewNotes) ||
    typeof candidate.isAvailable !== "boolean"
    || (candidate.identityVerification !== null && (!isRecord(candidate.identityVerification) || typeof candidate.identityVerification.id !== "string" || typeof candidate.identityVerification.status !== "string" || typeof candidate.identityVerification.result !== "string"))
  ) {
    return null;
  }

  return {
    id: candidate.id,
    displayName: candidate.displayName,
    professionalTitle: typeof candidate.professionalTitle === "string" ? candidate.professionalTitle : null,
    serviceArea: typeof candidate.serviceArea === "string" ? candidate.serviceArea : null,
    bio: typeof candidate.bio === "string" ? candidate.bio : null,
    reviewDetailsAvailable: isNullableString(candidate.professionalTitle) && isNullableString(candidate.serviceArea) && isNullableString(candidate.bio),
    verificationStatus: candidate.verificationStatus,
    reviewedAt: candidate.reviewedAt,
    reviewNotes: candidate.reviewNotes,
    isAvailable: candidate.isAvailable,
    identityVerification: candidate.identityVerification as AdminProfessionalProfile["identityVerification"],
    categories: Array.isArray(candidate.categories) && candidate.categories.every((category) => isRecord(category) && typeof category.id === "string" && typeof category.name === "string" && typeof category.isActive === "boolean") ? candidate.categories : null,
  };
}

function PendingActions({ item }: { item: AdminProfessional }) {
  const { visibility, actions } = professionalPendingActions(item);
  return <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-slate-800">
    <p className="font-semibold">Situação para aparecer nas categorias</p>
    <p className="mt-1">{visibility}</p>
    {actions.length > 0 ? <><p className="mt-2 font-semibold">Próximas ações</p><ul className="mt-1 list-disc space-y-1 pl-5">{actions.map((action) => <li key={action}>{action}</li>)}</ul></> : null}
  </div>;
}

function ProfessionalReview({ item, accessToken, onReviewed }: { item: AdminProfessional; accessToken: string; onReviewed: (status: "APPROVED" | "REJECTED", reviewedAt: string, reviewNotes: string | null) => void }) {
  const profile = item.professionalProfile;
  return <details className="rounded-xl border border-blue-200 bg-white p-3 text-sm text-slate-700">
    <summary className="cursor-pointer font-semibold text-blue-700">Analisar perfil profissional</summary>
    {profile.reviewDetailsAvailable ? <div className="mt-3 space-y-2 break-words">
      <p><strong>Nome público:</strong> {profile.displayName}</p>
      <p><strong>Serviço principal:</strong> {profile.professionalTitle || "Não informado"}</p>
      <p><strong>Área de atendimento:</strong> {profile.serviceArea || "Não informada"}</p>
      <p className="whitespace-pre-wrap"><strong>Descrição:</strong> {profile.bio || "Não informada"}</p>
      <p><strong>Categorias:</strong> {formatCategories(profile.categories)}</p>
      <p><strong>Identidade:</strong> {formatIdentityStatus(profile.identityVerification)}</p>
      <p className="text-xs text-slate-600">A análise do perfil é separada da conferência de identidade.</p>
      <AdminProfessionalVerificationAction userId={item.id} verificationStatus={profile.verificationStatus} accessToken={accessToken} onReviewed={onReviewed} />
    </div> : <p className="mt-3 text-red-700">Detalhes indisponíveis. Atualize a página e confira a versão da API antes de decidir.</p>}
  </details>;
}

function parseAdminProfessional(value: unknown): AdminProfessional | null {
  if (!isRecord(value)) {
    return null;
  }

  const candidate: Partial<AdminProfessional> = value;
  const parsedProfile = parseAdminProfessionalProfile(candidate.professionalProfile);

  if (
    typeof candidate.id !== "string" ||
    typeof candidate.name !== "string" ||
    typeof candidate.email !== "string" ||
    !isNullableString(candidate.phone) ||
    typeof candidate.status !== "string" ||
    typeof candidate.emailVerified !== "boolean" ||
    typeof candidate.phoneVerified !== "boolean" ||
    typeof candidate.createdAt !== "string" ||
    !parsedProfile
  ) {
    return null;
  }

  return {
    id: candidate.id,
    name: candidate.name,
    email: candidate.email,
    phone: candidate.phone,
    status: candidate.status,
    emailVerified: candidate.emailVerified,
    phoneVerified: candidate.phoneVerified,
    createdAt: candidate.createdAt,
    professionalProfile: parsedProfile,
  };
}

function parsePagination(value: unknown): AdminProfessionalsPagination | null {
  if (!isRecord(value)) {
    return null;
  }

  const candidate: Partial<AdminProfessionalsPagination> = value;
  const page = candidate.page;
  const pageSize = candidate.pageSize;
  const total = candidate.total;
  const totalPages = candidate.totalPages;

  if (
    !isPositiveInteger(page) ||
    !isPositiveInteger(pageSize) ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    total < 0 ||
    typeof totalPages !== "number" ||
    !Number.isInteger(totalPages) ||
    totalPages < 0
  ) {
    return null;
  }

  return {
    page,
    pageSize,
    total,
    totalPages,
  };
}

function parseAdminProfessionalsApiResponse(payload: unknown): AdminProfessionalsApiResponse | null {
  if (!isRecord(payload)) {
    return null;
  }

  const root = isRecord(payload.data) ? payload.data : payload;

  if (!Array.isArray(root.items)) {
    return null;
  }

  const items: AdminProfessional[] = [];

  for (const item of root.items) {
    const parsedItem = parseAdminProfessional(item);

    if (!parsedItem) {
      return null;
    }

    items.push(parsedItem);
  }

  const pagination = parsePagination(root.pagination);

  if (!pagination) {
    return null;
  }

  return {
    items,
    pagination,
  };
}

function formatRegistrationDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Data indisponível";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function getAccountStatusTone(status: string): string {
  if (status === "ACTIVE") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  if (status === "PENDING") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }

  if (status === "SUSPENDED" || status === "BLOCKED" || status === "DEACTIVATED") {
    return "border-red-200 bg-red-50 text-red-700";
  }

  return "border-slate-200 bg-slate-100 text-slate-700";
}

function formatVerificationStatus(status: string): string {
  if (isKnownVerificationStatus(status)) {
    if (status === "NOT_STARTED") {
      return "Não iniciada";
    }

    if (status === "PENDING") {
      return "Pendente";
    }

    if (status === "APPROVED") {
      return "Aprovada";
    }

    return "Rejeitada";
  }

  return status;
}

function formatAvailability(isAvailable: boolean): string {
  return isAvailable ? "Disponível" : "Indisponível";
}

function formatIdentityStatus(identity: AdminProfessionalProfile["identityVerification"]): string {
  if (!identity) return "Não enviada";
  if (identity.status === "UNDER_REVIEW") return "Em análise";
  if (identity.status === "CLOSED" && identity.result === "CONFIRMED") return "Confirmada";
  if (identity.status === "CLOSED" && identity.result === "NOT_CONFIRMED") return "Não confirmada";
  if (identity.status === "CLOSED" && identity.result === "INCONCLUSIVE") return "Inconclusiva";
  return "Não enviada";
}

function buildErrorMessage(state: RequestState): string {
  if (state === "unauthorized") {
    return "Sessão inválida ou expirada. Faça login novamente para continuar.";
  }

  if (state === "forbidden") {
    return "Acesso não autorizado para visualizar a listagem de profissionais.";
  }

  return "Não foi possível carregar os profissionais agora. Tente novamente.";
}

export function AdminProfessionalsPage() {
  const { isLoading, isAuthenticated, accessToken, user } = useAuth();

  const [page, setPage] = useState(1);
  const [response, setResponse] = useState<AdminProfessionalsApiResponse | null>(null);
  const [requestState, setRequestState] = useState<RequestState>("idle");

  const handleStatusChanged = useCallback(
    (userId: string, status: ManageableAdminUserStatus) => {
      setResponse((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === userId ? { ...item, status } : item,
              ),
            }
          : current,
      );
    },
    [],
  );

  const handleVerificationReviewed = useCallback(
    (userId: string, verificationStatus: "APPROVED" | "REJECTED", reviewedAt: string, reviewNotes: string | null) => {
      setResponse((current) => current ? { ...current, items: current.items.map((item) => item.id === userId ? { ...item, professionalProfile: { ...item.professionalProfile, verificationStatus, reviewedAt, reviewNotes } } : item) } : current);
    },
    [],
  );

  const isAdmin = useMemo(() => {
    if (!user) {
      return false;
    }

    return user.roles.includes("ADMIN");
  }, [user]);

  const totalPages = Math.max(1, response?.pagination.totalPages ?? 1);
  const isFirstPage = page <= 1;
  const isLastPage = page >= totalPages;

  const fetchProfessionals = useCallback(
    async (targetPage: number): Promise<void> => {
      if (!accessToken) {
        return;
      }

      setRequestState("loading");

      try {
        const url = new URL(adminProfessionalsUrl);
        url.searchParams.set("page", String(targetPage));
        url.searchParams.set("pageSize", String(PAGE_SIZE));

        const httpResponse = await fetch(url.toString(), {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          credentials: "include",
          cache: "no-store",
        });

        if (httpResponse.status === 401) {
          setResponse(null);
          setRequestState("unauthorized");
          return;
        }

        if (httpResponse.status === 403) {
          setResponse(null);
          setRequestState("forbidden");
          return;
        }

        const payload = (await httpResponse.json().catch(() => null)) as unknown;

        if (!httpResponse.ok) {
          setResponse(null);
          setRequestState("error");
          return;
        }

        const parsed = parseAdminProfessionalsApiResponse(payload);

        if (!parsed) {
          setResponse(null);
          setRequestState("error");
          return;
        }

        setResponse(parsed);
        setRequestState(parsed.items.length === 0 ? "empty" : "success");
      } catch {
        setResponse(null);
        setRequestState("error");
      }
    },
    [accessToken],
  );

  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (!isAuthenticated || !isAdmin || !accessToken) {
      setResponse(null);
      setRequestState("idle");
      return;
    }

    void fetchProfessionals(page);
  }, [accessToken, fetchProfessionals, isAdmin, isAuthenticated, isLoading, page]);

  if (isLoading) {
    return (
      <main className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm" aria-live="polite">
            <div className="flex items-center gap-3 text-slate-700">
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              <p className="text-sm font-medium">Carregando sessão administrativa...</p>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <section className="rounded-3xl border border-amber-200 bg-amber-50 p-8" aria-labelledby="admin-professionals-signin-required-title">
            <h1 id="admin-professionals-signin-required-title" className="text-2xl font-bold tracking-tight text-amber-900 sm:text-3xl">
              Área administrativa
            </h1>
            <p className="mt-3 max-w-2xl leading-7 text-amber-800">
              Para visualizar os profissionais, é necessário entrar com uma conta administrativa.
            </p>
            <Link
              href="/entrar"
              className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Entrar
            </Link>
          </section>
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <section className="rounded-3xl border border-red-200 bg-red-50 p-8" role="alert" aria-labelledby="admin-professionals-forbidden-title">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <h1 id="admin-professionals-forbidden-title" className="text-2xl font-bold tracking-tight text-red-900 sm:text-3xl">
                  Acesso não autorizado
                </h1>
                <p className="mt-3 max-w-2xl leading-7 text-red-800">
                  Sua conta não possui permissão para acessar a listagem administrativa de profissionais.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <AdminBackLink />
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Profissionais</h1>
          <p className="mt-3 max-w-3xl leading-7 text-slate-600">
            Acompanhe os profissionais cadastrados com dados essenciais de conta, verificação e disponibilidade.
          </p>
        </header>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">Listagem paginada</h2>
              <p className="mt-1 text-sm text-slate-600">Total de profissionais: {response?.pagination.total ?? 0}</p>
            </div>

            <div className="text-sm text-slate-600">
              Página {response?.pagination.page ?? page} de {totalPages}
            </div>
          </div>

          {requestState === "loading" ? (
            <div className="py-12">
              <div className="flex items-center gap-3 text-slate-700">
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                <p className="text-sm font-medium">Carregando profissionais...</p>
              </div>
            </div>
          ) : null}

          {requestState === "error" || requestState === "unauthorized" || requestState === "forbidden" ? (
            <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5" role="alert">
              <p className="text-sm font-medium leading-6 text-red-700">{buildErrorMessage(requestState)}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void fetchProfessionals(page)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                >
                  Tentar novamente
                </button>

                {requestState === "unauthorized" ? (
                  <Link
                    href="/entrar"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                  >
                    Ir para login
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          {requestState === "empty" ? (
            <div className="py-12">
              <p className="text-sm leading-6 text-slate-600">Nenhum profissional encontrado nesta página.</p>
            </div>
          ) : null}

          {requestState === "success" && response ? (
            <>
              <div className="mt-6 space-y-4 xl:hidden">
                {response.items.map((item) => (
                  <article key={item.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <h3 className="break-words text-base font-semibold text-slate-950">{item.professionalProfile.displayName}</h3>
                    <div className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
                      <p>
                        <span className="font-medium text-slate-900">Nome cadastral:</span> <span className="break-words">{item.name}</span>
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">E-mail:</span> <span className="break-all">{item.email}</span>
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Telefone:</span> {item.phone ?? "Não informado"}
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Conta:</span>{" "}
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] ${getAccountStatusTone(item.status)}`}
                        >
                          {item.status}
                        </span>
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Perfil profissional:</span> {formatVerificationStatus(item.professionalProfile.verificationStatus)}
                      </p>
                      <p><span className="font-medium text-slate-900">Categorias:</span> {formatCategories(item.professionalProfile.categories)}</p>
                      <p><span className="font-medium text-slate-900">Identidade:</span> {formatIdentityStatus(item.professionalProfile.identityVerification)}</p>
                      {item.professionalProfile.reviewNotes ? <p><span className="font-medium text-slate-900">Nota da revisão:</span> {item.professionalProfile.reviewNotes}</p> : null}
                      <p>
                        <span className="font-medium text-slate-900">Disponibilidade:</span> {formatAvailability(item.professionalProfile.isAvailable)}
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Verificações da conta:</span> E-mail {item.emailVerified ? "verificado" : "não verificado"} · Telefone {item.phoneVerified ? "verificado" : "não verificado"}
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Cadastro:</span> {formatRegistrationDate(item.createdAt)}
                      </p>
                    </div>
                    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
                      <PendingActions item={item} />
                      <ProfessionalReview item={item} accessToken={accessToken ?? ""} onReviewed={(status, reviewedAt, reviewNotes) => handleVerificationReviewed(item.id, status, reviewedAt, reviewNotes)} />
                      {item.professionalProfile.identityVerification ? <Link href={`/admin/verificacoes-identidade?attemptId=${encodeURIComponent(item.professionalProfile.identityVerification.id)}`} className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800">{item.professionalProfile.identityVerification.status === "UNDER_REVIEW" ? "Analisar documentos" : "Ver análise de identidade"}</Link> : null}
                      <AdminUserStatusAction
                        userId={item.id}
                        userName={item.professionalProfile.displayName}
                        status={item.status}
                        accessToken={accessToken ?? ""}
                        onStatusChanged={handleStatusChanged}
                      />
                    </div>
                  </article>
                ))}
              </div>

              <div className="mt-6 hidden xl:block">
                <table className="min-w-full border-separate border-spacing-0">
                  <caption className="sr-only">Lista administrativa de profissionais</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Profissional
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Contato
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Conta
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Perfil profissional
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">Identidade</th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Disponibilidade
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Cadastro
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        Ações
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {response.items.map((item) => (
                      <tr key={item.id} className="align-top">
                        <td className="max-w-xs break-words border-b border-slate-100 px-3 py-4 text-sm text-slate-900">
                          <p className="font-semibold">{item.professionalProfile.displayName}</p>
                          <p className="mt-1">{item.name}</p>
                          <p className="mt-1 break-all text-slate-700">{item.email}</p>
                          <p className="mt-2 text-slate-700"><span className="font-medium">Categorias:</span> {formatCategories(item.professionalProfile.categories)}</p>
                        </td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          {item.phone ?? "Não informado"}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] ${getAccountStatusTone(item.status)}`}
                          >
                            {item.status}
                          </span>
                          <p className="mt-2 text-xs text-slate-600">
                            E-mail: {item.emailVerified ? "verificado" : "não verificado"}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            Telefone: {item.phoneVerified ? "verificado" : "não verificado"}
                          </p>
                        </td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          {formatVerificationStatus(item.professionalProfile.verificationStatus)}
                          {item.professionalProfile.reviewNotes ? <p className="mt-2 text-xs text-slate-600">{item.professionalProfile.reviewNotes}</p> : null}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">{formatIdentityStatus(item.professionalProfile.identityVerification)}</td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          {formatAvailability(item.professionalProfile.isAvailable)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          {formatRegistrationDate(item.createdAt)}
                        </td>
                        <td className="space-y-3 border-b border-slate-100 px-3 py-4 text-sm text-slate-700">
                          <PendingActions item={item} />
                          <ProfessionalReview item={item} accessToken={accessToken ?? ""} onReviewed={(status, reviewedAt, reviewNotes) => handleVerificationReviewed(item.id, status, reviewedAt, reviewNotes)} />
                          {item.professionalProfile.identityVerification ? <Link href={`/admin/verificacoes-identidade?attemptId=${encodeURIComponent(item.professionalProfile.identityVerification.id)}`} className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800">{item.professionalProfile.identityVerification.status === "UNDER_REVIEW" ? "Analisar documentos" : "Ver análise de identidade"}</Link> : null}
                          <AdminUserStatusAction
                            userId={item.id}
                            userName={item.professionalProfile.displayName}
                            status={item.status}
                            accessToken={accessToken ?? ""}
                            onStatusChanged={handleStatusChanged}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
              disabled={requestState === "loading" || isFirstPage}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Anterior
            </button>

            <p className="text-sm text-slate-600">
              Página {response?.pagination.page ?? page} de {totalPages}
            </p>

            <button
              type="button"
              onClick={() => setPage((currentPage) => currentPage + 1)}
              disabled={requestState === "loading" || isLastPage}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Próxima
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
