"use client";

import { type FormEvent, useState } from "react";
import { CurrentUserPhoneApiError, formatBrazilianPhoneInput, updateCurrentUserPhone } from "../../lib/phone-verification";

export function ChangeUnverifiedPhone({ accessToken, disabled, editing, onEditingChange, onUpdated }: {
  accessToken: string;
  disabled: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onUpdated: () => Promise<void>;
}) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setPhone("");
    setPassword("");
    setError(null);
    onEditingChange(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const digits = phone.replace(/\D/gu, "");
    if (digits.length !== 10 && digits.length !== 11) { setError("Informe um telefone válido com DDD."); return; }
    if (!password) { setError("Informe sua senha atual."); return; }
    setSaving(true);
    setError(null);
    try {
      await updateCurrentUserPhone(accessToken, { phone, currentPassword: password });
      setPhone("");
      setPassword("");
      onEditingChange(false);
      await onUpdated();
    } catch (cause) {
      setError(cause instanceof CurrentUserPhoneApiError ? cause.message : "Não foi possível alterar o telefone agora.");
    } finally { setSaving(false); }
  }

  if (!editing) return <button type="button" disabled={disabled} onClick={() => onEditingChange(true)} className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-blue-300 px-3 py-2 font-semibold text-blue-800 disabled:opacity-60">Corrigir telefone</button>;
  return <form onSubmit={(event) => void save(event)} className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" noValidate>
    <p className="text-sm text-slate-700">Por segurança, confirme sua senha para alterar o telefone.</p>
    <div><label htmlFor="onboarding-new-phone" className="block font-semibold text-slate-800">Novo telefone com DDD</label><input id="onboarding-new-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(formatBrazilianPhoneInput(event.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3" /></div>
    <div><label htmlFor="onboarding-current-password" className="block font-semibold text-slate-800">Senha atual</label><input id="onboarding-current-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3" /></div>
    {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><button type="submit" disabled={saving} className="min-h-11 rounded-xl bg-blue-700 px-4 font-semibold text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar telefone"}</button><button type="button" disabled={saving} onClick={cancel} className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold text-slate-700">Cancelar</button></div>
  </form>;
}
