"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl } from "../../lib/api";

type Channel = "WHATSAPP" | "EMAIL";
type Status = "enabled" | "disabled" | "mixed";
export function CommunicationChannelPreferences({ accessToken }: { accessToken: string }) {
  const [value, setValue] = useState<{ whatsapp: Status; email: Status } | null>(null);
  const [busy, setBusy] = useState<Channel | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const url = `${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/users/me/communication-channel-preferences`;
  useEffect(() => { const controller = new AbortController(); void (async () => { try { const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, credentials: "include", cache: "no-store", signal: controller.signal }); const data: unknown = response.ok ? await response.json() : null; const valid = (item: unknown): item is Status => item === "enabled" || item === "disabled" || item === "mixed"; if (!data || typeof data !== "object" || !("whatsapp" in data) || !("email" in data) || !valid(data.whatsapp) || !valid(data.email)) throw new Error(); setValue({ whatsapp: data.whatsapp, email: data.email }); } catch { if (!controller.signal.aborted) setError("Não foi possível carregar suas preferências de comunicação."); } })(); return () => controller.abort(); }, [accessToken, url]);
  async function update(channel: Channel, enabled: boolean) {
    if (busy) return;
    setBusy(channel); setError(""); setMessage("");
    try { const response = await fetch(url, { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ channel, enabled }) }); if (!response.ok) throw new Error(); setValue((current) => current ? { ...current, [channel === "WHATSAPP" ? "whatsapp" : "email"]: enabled ? "enabled" : "disabled" } : current); setMessage("Preferências atualizadas."); } catch { setError("Não foi possível salvar suas preferências."); } finally { setBusy(null); }
  }
  const statusLabel = (status: Status) => status === "enabled" ? "Permitidas" : status === "disabled" ? "Desativadas" : "Preferências diferentes por tipo";
  return <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="communication-settings-title"><h2 id="communication-settings-title" className="text-lg font-bold text-slate-950">Comunicações da Soravi</h2><p className="mt-2 text-sm leading-6 text-slate-600">Escolha se deseja receber mensagens sobre sua conta, solicitações, propostas e oportunidades. Códigos e mensagens necessárias para acesso e segurança continuam sendo enviados.</p>{value ? <div className="mt-4 space-y-5">{([ ["WHATSAPP", "WhatsApp", value.whatsapp], ["EMAIL", "E-mail", value.email] ] as const).map(([channel, label, status]) => <div key={channel} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold text-slate-900">{label}</p><p className="mt-1 text-sm text-slate-600">{statusLabel(status)}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={Boolean(busy) || status === "enabled"} onClick={() => void update(channel, true)} className="min-h-11 rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">Permitir</button><button type="button" disabled={Boolean(busy) || status === "disabled"} onClick={() => void update(channel, false)} className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Não receber</button></div></div>)}</div> : !error ? <p className="mt-3 text-sm text-slate-600">Carregando preferências...</p> : null}{message ? <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p> : null}{error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}</section>;
}
