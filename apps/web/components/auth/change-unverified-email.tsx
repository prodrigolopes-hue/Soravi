"use client";

import { useState } from "react";
import { apiBaseUrl } from "../../lib/api";

export function ChangeUnverifiedEmail({ accessToken, currentEmail, onUpdated, fullWidth = false }: { accessToken: string; currentEmail: string; onUpdated: () => Promise<boolean>; fullWidth?: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(currentEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const normalized = email.trim();
      const response = await fetch(`${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/users/me/unverified-email`, { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ email: normalized, currentPassword: password }) });
      if (!response.ok) { const result: unknown = await response.json().catch(() => null); throw new Error(result && typeof result === "object" && "message" in result && typeof result.message === "string" ? result.message : "Não foi possível alterar o e-mail. Tente novamente."); }
      setPassword(""); setOpen(false);
      const refreshed = await onUpdated().catch(() => false);
      try {
        const request = await fetch(`${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/auth/email-verification/request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: normalized }), cache: "no-store" });
        setMessage(request.ok ? `E-mail atualizado. Solicitamos um link de confirmação para ${normalized}.${refreshed ? "" : " Atualize a página para ver o novo endereço."}` : `E-mail atualizado para ${normalized}. Solicite um novo link de confirmação.`);
      } catch { setMessage(`E-mail atualizado para ${normalized}. Solicite um novo link de confirmação.`); }
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível alterar o e-mail."); } finally { setBusy(false); }
  }
  return <div className="mt-3"><button type="button" onClick={() => { setOpen(!open); setError(""); setMessage(""); setEmail(currentEmail); setPassword(""); }} className={fullWidth ? "min-h-11 w-full rounded-xl border border-blue-600 px-4 py-2 font-semibold text-blue-700 hover:bg-blue-50" : "min-h-11 rounded-xl border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800"}>{open ? "Cancelar alteração" : fullWidth ? "Alterar e-mail" : "Corrigir e-mail"}</button>{open ? <form onSubmit={(event) => void submit(event)} className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="text-sm text-slate-700">Informe o e-mail correto e sua senha. Os links enviados ao endereço anterior deixarão de funcionar.</p><label className="block text-sm font-semibold text-slate-800">E-mail correto<input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal" /></label><label className="block text-sm font-semibold text-slate-800">Senha da sua conta<input type="password" required maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal" /></label><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">{busy ? "Salvando..." : "Salvar e solicitar link"}</button></form> : null}{error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}{message ? <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p> : null}</div>;
}
