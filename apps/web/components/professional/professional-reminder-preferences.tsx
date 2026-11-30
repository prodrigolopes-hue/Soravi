"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl } from "../../lib/api";

export function ProfessionalReminderPreferences({ accessToken }: { accessToken: string }) {
  const [preferences, setPreferences] = useState<{ whatsapp: boolean; email: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const url = `${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/users/me/professional-registration-reminder-preferences`;
  useEffect(() => {
    const controller = new AbortController();
    void (async () => { try { const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, credentials: "include", cache: "no-store", signal: controller.signal }); const data: unknown = response.ok ? await response.json() : null; if (!data || typeof data !== "object" || !("whatsapp" in data) || typeof data.whatsapp !== "boolean" || !("email" in data) || typeof data.email !== "boolean") throw new Error(); setPreferences({ whatsapp: data.whatsapp, email: data.email }); } catch { if (!controller.signal.aborted) setError("Não foi possível carregar suas preferências de lembretes."); } })();
    return () => controller.abort();
  }, [accessToken, url]);
  async function save() {
    if (!preferences || busy) return;
    setBusy(true); setError(""); setMessage("");
    try { const response = await fetch(url, { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(preferences) }); if (!response.ok) throw new Error(); setMessage("Preferências de lembretes salvas."); } catch { setError("Não foi possível salvar suas preferências."); } finally { setBusy(false); }
  }
  return <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="registration-reminder-preferences-title"><h2 id="registration-reminder-preferences-title" className="text-lg font-bold text-slate-950">Lembretes para concluir o cadastro</h2><p className="mt-2 text-sm leading-6 text-slate-600">Escolha como prefere receber lembretes enquanto seu cadastro profissional estiver incompleto. Você pode alterar essas opções quando quiser.</p>{preferences ? <><div className="mt-4 space-y-3"><label className="flex items-start gap-3 text-sm text-slate-800"><input type="checkbox" checked={preferences.whatsapp} onChange={(event) => { setPreferences({ ...preferences, whatsapp: event.target.checked }); setMessage(""); }} className="mt-1 size-4" />Aceito receber lembretes de cadastro pelo WhatsApp.</label><label className="flex items-start gap-3 text-sm text-slate-800"><input type="checkbox" checked={preferences.email} onChange={(event) => { setPreferences({ ...preferences, email: event.target.checked }); setMessage(""); }} className="mt-1 size-4" />Receber lembretes de cadastro por e-mail.</label></div><button type="button" onClick={() => void save()} disabled={busy} className="mt-4 min-h-11 rounded-xl border border-blue-300 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">{busy ? "Salvando..." : "Salvar preferências"}</button></> : !error ? <p className="mt-3 text-sm text-slate-600">Carregando preferências...</p> : null}{message ? <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p> : null}{error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}</section>;
}
