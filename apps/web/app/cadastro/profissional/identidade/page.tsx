"use client";

import Link from "next/link";
import { useAuth } from "../../../../components/auth/auth-provider";
import { PersonalIdentityCollection } from "../../../../components/professional/personal-identity-collection";
import { ProfessionalIdentityDocumentUpload } from "../../../../components/professional/professional-identity-document-upload";
import { ProfessionalCompletionProgress } from "../../../../components/professional/professional-completion-progress";

export default function ProfessionalIdentityRegistrationPage() {
  const { accessToken, isAuthenticated, isLoading, user, refreshUser } = useAuth();
  if (isLoading) return <main className="mx-auto max-w-2xl p-8">Carregando cadastro...</main>;
  if (!isAuthenticated || !accessToken || !user) return <main className="mx-auto max-w-2xl p-8"><p>Entre na sua conta profissional para continuar seu cadastro.</p><Link className="text-blue-700 underline" href="/entrar">Entrar</Link></main>;
  if (!user.roles.includes("PROFESSIONAL")) return <main className="mx-auto max-w-2xl p-8">Esta etapa é exclusiva para profissionais.</main>;
  return <main className="min-h-screen bg-slate-50"><div className="mx-auto max-w-2xl px-4 py-10">
    <p className="font-semibold text-blue-700">Cadastro profissional</p>
    <h1 className="mt-2 text-3xl font-bold text-slate-950">Confirme sua identidade</h1>
    <p className="mt-3 leading-7 text-slate-600">Informe seu CPF e envie seu documento e sua selfie para análise. Você poderá receber novas oportunidades depois que sua identidade for confirmada e seu perfil aprovado.</p>
    <p className="mt-3 text-sm text-slate-600">Na próxima etapa, confirme seu e-mail e seu telefone.</p>
    <ProfessionalCompletionProgress user={user} showAction={false} />
    <PersonalIdentityCollection key={`${user.id}:${accessToken}`} userId={user.id} accessToken={accessToken} />
    <ProfessionalIdentityDocumentUpload accessToken={accessToken} onEvidenceSubmitted={refreshUser} />
    {user.professionalRegistrationCompleted ? <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5"><p role="status" className="font-semibold text-emerald-900">Documentos enviados para análise.</p><p className="mt-2 text-sm leading-6 text-emerald-900">Agora confirme seu e-mail e seu telefone para continuar o cadastro.</p><Link className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-5 py-3 text-base font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:w-auto" href="/cadastro/profissional/contatos">Continuar para confirmar contatos</Link></div> : <div className="mt-6"><p className="text-sm text-slate-600">Você poderá enviar os documentos depois. Até a confirmação da identidade, não receberá novas oportunidades.</p><Link className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-800" href="/cadastro/profissional/contatos">Enviar documentos depois</Link></div>}
  </div></main>;
}
