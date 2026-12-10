"use client";

import Link from "next/link";
import { useState } from "react";
import { confirmPhoneVerification, PhoneVerificationApiError, requestPhoneVerification } from "../../lib/phone-verification";
import { ChangeUnverifiedEmail } from "../auth/change-unverified-email";
import { ChangeUnverifiedPhone } from "./change-unverified-phone";

export function ProfessionalContactVerification({ accessToken, email, phone, emailVerified, phoneVerified, onPhoneVerified, emailVerificationFrom = "professional-profile" }: { accessToken: string; email: string; phone: string | null; emailVerified: boolean; phoneVerified: boolean; onPhoneVerified: () => Promise<boolean>; emailVerificationFrom?: "professional-profile" | "professional-onboarding" }) {
  const [code, setCode] = useState(""); const [sending, setSending] = useState(false); const [confirming, setConfirming] = useState(false); const [sent, setSent] = useState(false); const [message, setMessage] = useState<string | null>(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneNeedsRefresh, setPhoneNeedsRefresh] = useState(false);
  async function sendCode() { if (sending) return; setSending(true); setMessage(null); try { await requestPhoneVerification(accessToken); setSent(true); setMessage("Enviamos um código para seu telefone."); } catch (error) { setMessage(error instanceof PhoneVerificationApiError ? error.message : "Não foi possível enviar o código agora."); } finally { setSending(false); } }
  async function confirmCode() { if (confirming || !/^\d{6}$/u.test(code)) { if (!/^\d{6}$/u.test(code)) setMessage("Digite os seis dígitos do código."); return; } setConfirming(true); setMessage(null); try { const confirmation = await confirmPhoneVerification(accessToken, code); await onPhoneVerified(); setMessage(confirmation.activatedCustomerAccount ? "Telefone confirmado. Sua conta de cliente foi ativada; seu perfil profissional continua sujeito à análise." : "Telefone confirmado."); } catch (error) { setMessage(error instanceof PhoneVerificationApiError ? error.message : "Não foi possível confirmar o telefone."); } finally { setConfirming(false); } }
  async function afterPhoneUpdated() {
    setSent(false);
    setCode("");
    const refreshed = await onPhoneVerified();
    setPhoneNeedsRefresh(!refreshed);
    setMessage(refreshed ? "Telefone atualizado. Solicite um novo código para confirmá-lo." : "Telefone atualizado, mas não foi possível atualizar a tela. Atualize a página antes de pedir um código.");
  }
  return <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="contact-verification-title">
    <h2 id="contact-verification-title" className="text-xl font-bold text-slate-950">Confirmações da conta</h2>
    <p className="mt-2 text-sm leading-6 text-slate-600">Usamos os contatos já cadastrados; não é necessário preenchê-los novamente.</p>
    <dl className="mt-5 space-y-4 text-sm">
      <div><dt className="font-semibold text-slate-800">E-mail</dt><dd className="mt-1 text-slate-700">{email} · {emailVerified ? "Confirmado" : "Pendente"}</dd>{!emailVerified ? <Link href={`/verificar-email?from=${emailVerificationFrom}`} className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-blue-300 px-3 py-2 font-semibold text-blue-800">Confirmar e-mail ou reenviar link</Link> : null}{!emailVerified ? <ChangeUnverifiedEmail accessToken={accessToken} currentEmail={email} onUpdated={onPhoneVerified} /> : null}</div>
      <div><dt className="font-semibold text-slate-800">Telefone</dt><dd className="mt-1 text-slate-700">{phone ?? "Não informado"} · {phoneVerified ? "Confirmado" : "Pendente"}</dd>
        {!phoneVerified && phone && !editingPhone && !phoneNeedsRefresh ? <><button type="button" disabled={sending || confirming} onClick={() => void sendCode()} className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-blue-300 px-3 py-2 font-semibold text-blue-800 disabled:opacity-60">{sending ? "Enviando..." : sent ? "Reenviar código pelo WhatsApp" : "Enviar código pelo WhatsApp"}</button>{sent ? <div className="mt-3 flex flex-wrap gap-2"><input inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/gu, "").slice(0, 6))} aria-label="Código de confirmação do telefone" className="min-h-11 w-40 rounded-xl border border-slate-300 px-3" /><button type="button" disabled={confirming} onClick={() => void confirmCode()} className="min-h-11 rounded-xl bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-60">{confirming ? "Confirmando..." : "Confirmar telefone"}</button></div> : null}</> : null}
        {!phoneVerified && !phoneNeedsRefresh ? <div><ChangeUnverifiedPhone accessToken={accessToken} disabled={sending || confirming} editing={editingPhone} onEditingChange={setEditingPhone} onUpdated={afterPhoneUpdated} /></div> : null}
      </div>
    </dl>{message ? <p role="status" className="mt-4 text-sm font-medium text-slate-700">{message}</p> : null}
  </section>;
}
