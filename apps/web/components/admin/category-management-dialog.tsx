"use client";

import { useEffect, useState } from "react";
import { adminCategoriesUrl } from "../../lib/api";

export type CategoryManagementItem = { id: string; name: string; slug: string; isActive: boolean; isFeatured: boolean | null; description: string | null; hasCardImage: boolean; displayOrder: number; createdAt: string; updatedAt: string };
type Mode = "edit" | "split";
type Preview = { serviceRequests: number; historicalRequests: number; professionals: Array<{ id: string; displayName: string; user: { email: string } }> };

export function CategoryCardEditor({ item, accessToken, onSaved }: { item: CategoryManagementItem; accessToken: string; onSaved: () => Promise<void> }) {
  const [description, setDescription] = useState(item.description ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save(kind: "description" | "image") {
    setBusy(true); setError(""); setMessage("");
    try {
      if (kind === "image" && (!file || file.size > 5 * 1024 * 1024)) throw new Error("Selecione uma imagem de até 5 MB.");
      const body = kind === "image" ? new FormData() : JSON.stringify({ description });
      if (body instanceof FormData && file) body.append("image", file);
      const response = await fetch(`${adminCategoriesUrl}/${encodeURIComponent(item.id)}/${kind === "image" ? "card-image" : "description"}`, { method: kind === "image" ? "PUT" : "PATCH", headers: { Authorization: `Bearer ${accessToken}`, ...(kind === "description" ? { "Content-Type": "application/json" } : {}) }, credentials: "include", body });
      if (!response.ok) { const data: unknown = await response.json().catch(() => null); throw new Error(data && typeof data === "object" && "message" in data && typeof data.message === "string" ? data.message : "Não foi possível salvar. Tente novamente."); }
      setMessage(kind === "image" ? "Imagem salva." : "Descrição salva.");
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível salvar."); } finally { setBusy(false); }
  }
  return <details className="rounded-lg border border-blue-200 p-2"><summary className="cursor-pointer text-sm font-semibold text-blue-800">Editar card</summary><div className="mt-3 space-y-3"><p className="text-xs text-slate-600">Personalize o card mostrado na página inicial quando esta categoria estiver em destaque.</p><label className="block text-sm font-semibold">Descrição<textarea value={description} maxLength={500} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2 font-normal" rows={3} /></label><button type="button" disabled={busy} onClick={() => void save("description")} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Salvar descrição</button><label className="block text-sm font-semibold">Imagem do computador<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm font-normal" /></label><p className="text-xs text-slate-600">JPG, PNG ou WebP, até 5 MB. A imagem será ajustada ao formato do card.</p><button type="button" disabled={busy || !file} onClick={() => void save("image")} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Enviar imagem</button>{message ? <p role="status" className="text-sm text-emerald-700">{message}</p> : null}{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}</div></details>;
}

export function CreateCategoryForm({ accessToken, onSaved }: { accessToken: string; onSaved: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const response = await fetch(adminCategoriesUrl, { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ name: name.trim() }) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : "Não foi possível criar a categoria.");
      setMessage(`Categoria “${name.trim()}” criada. Ela já está disponível na lista de categorias.`);
      setName("");
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível criar a categoria."); } finally { setBusy(false); }
  }
  return <form onSubmit={(event) => void submit(event)} className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4"><h3 className="font-bold text-slate-950">Criar categoria</h3><p className="mt-1 text-sm text-slate-700">A categoria ficará ativa e poderá ser selecionada. Para mostrá-la na página inicial, escolha essa opção na lista.</p><label className="mt-4 block text-sm font-semibold text-slate-900" htmlFor="new-category-name">Nome da categoria</label><div className="mt-2 flex flex-col gap-2 sm:flex-row"><input id="new-category-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3" /><button disabled={busy || !name.trim()} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50" type="submit">{busy ? "Criando..." : "Criar categoria"}</button></div>{message ? <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p> : null}{error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}</form>;
}

export function CategoryActiveToggle({ item, accessToken, onSaved }: { item: CategoryManagementItem; accessToken: string; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggle() {
    const prompt = item.isActive ? `Desativar “${item.name}”? Ela sairá das escolhas e da página inicial. Solicitações existentes dessa categoria deixarão de gerar novas oportunidades enquanto ela estiver inativa. Os vínculos e o histórico serão preservados.` : `Reativar “${item.name}”? Ela voltará a aparecer nas escolhas, mas não retornará automaticamente ao destaque da página inicial.`;
    if (!window.confirm(prompt)) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`${adminCategoriesUrl}/${encodeURIComponent(item.id)}/active`, { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ isActive: !item.isActive, expectedActive: item.isActive }) });
      if (!response.ok) { const body: unknown = await response.json().catch(() => null); throw new Error(body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : "Não foi possível alterar a categoria."); }
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível alterar a categoria."); } finally { setBusy(false); }
  }
  return <div><button type="button" disabled={busy} onClick={() => void toggle()} className="min-h-11 rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold text-slate-800 disabled:opacity-50">{busy ? "Salvando..." : item.isActive ? "Desativar categoria" : "Reativar categoria"}</button>{error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}</div>;
}

export function CategoryManagementButtons({ item, onOpen }: { item: CategoryManagementItem; onOpen: (value: { item: CategoryManagementItem; mode: Mode }) => void }) {
  return <div className="flex flex-wrap gap-2"><button type="button" onClick={() => onOpen({ item, mode: "edit" })} className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800">Editar nome</button><button type="button" disabled={!item.isActive} onClick={() => onOpen({ item, mode: "split" })} className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">Separar</button></div>;
}

export function CategoryFeaturedToggle({ item, accessToken, onSaved }: { item: CategoryManagementItem; accessToken: string; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (item.isFeatured === null) return <p className="text-xs text-slate-600">Controle da página inicial indisponível.</p>;
  async function toggle() {
    setBusy(true); setError(null);
    try {
      const response = await fetch(`${adminCategoriesUrl}/${encodeURIComponent(item.id)}/featured`, { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ isFeatured: !item.isFeatured }) });
      if (!response.ok) { const body: unknown = await response.json().catch(() => null); throw new Error(body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : "Não foi possível alterar o destaque."); }
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível alterar o destaque."); } finally { setBusy(false); }
  }
  return <div><button type="button" disabled={busy || (!item.isActive && !item.isFeatured)} onClick={() => void toggle()} className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">{busy ? "Salvando..." : item.isFeatured ? "Retirar da página inicial" : "Mostrar na página inicial"}</button>{error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}</div>;
}

export function CategoryManagementDialog({ item, mode, accessToken, onClose, onSaved }: { item: CategoryManagementItem; mode: Mode; accessToken: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(item.name);
  const [newName, setNewName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(mode === "split");
  useEffect(() => {
    if (mode !== "split") return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${adminCategoriesUrl}/${encodeURIComponent(item.id)}/split-preview`, { headers: { Authorization: `Bearer ${accessToken}` }, credentials: "include", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Não foi possível consultar os vínculos da categoria.");
        const data: unknown = await response.json();
        if (!data || typeof data !== "object" || !("professionals" in data) || !Array.isArray(data.professionals) || !("serviceRequests" in data) || typeof data.serviceRequests !== "number" || !("historicalRequests" in data) || typeof data.historicalRequests !== "number" || !data.professionals.every((p: unknown) => p && typeof p === "object" && "id" in p && typeof p.id === "string" && "displayName" in p && typeof p.displayName === "string" && "user" in p && !!p.user && typeof p.user === "object" && "email" in p.user && typeof p.user.email === "string")) throw new Error("Resposta inválida. Tente novamente.");
        setPreview(data as Preview);
      } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Erro ao consultar os vínculos."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [mode, item.id, accessToken]);

  async function save() {
    if (!name.trim() || (mode === "split" && !newName.trim())) { setError("Preencha os nomes das categorias."); return; }
    setBusy(true); setError(null);
    try {
      const url = `${adminCategoriesUrl}/${encodeURIComponent(item.id)}${mode === "split" ? "/split" : ""}`;
      const response = await fetch(url, { method: mode === "split" ? "POST" : "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(mode === "split" ? { expectedName: item.name, originalName: name.trim(), newName: newName.trim(), professionalProfileIds: selected } : { expectedName: item.name, name: name.trim() }) });
      if (!response.ok) { const body = await response.json().catch(() => null) as { message?: string } | null; throw new Error(typeof body?.message === "string" ? body.message : "Não foi possível salvar a alteração."); }
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível salvar a alteração."); }
    finally { setBusy(false); }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="manage-category-title"><div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"><h3 id="manage-category-title" className="text-xl font-bold">{mode === "edit" ? "Editar categoria" : "Separar categoria"}</h3><p className="mt-2 text-sm text-slate-600">O endereço atual ({item.slug}) e os vínculos existentes serão preservados.</p><label className="mt-5 block text-sm font-semibold">{mode === "split" ? "Nome da categoria original" : "Nome da categoria"}<input maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>{mode === "split" ? <><label className="mt-4 block text-sm font-semibold">Nome da nova categoria<input maxLength={120} value={newName} onChange={(event) => setNewName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>{loading ? <p className="mt-4">Consultando vínculos…</p> : null}{preview ? <><p className="mt-4 text-sm text-slate-700">{preview.serviceRequests} solicitações de serviço e {preview.historicalRequests} sugestões com esta categoria como resolução principal continuarão na categoria original. Selecione quem também deve receber a nova categoria:</p><ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">{preview.professionals.map((professional) => <li key={professional.id}><label className="flex items-center gap-2"><input type="checkbox" checked={selected.includes(professional.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, professional.id] : current.filter((id) => id !== professional.id))} />{professional.displayName} <span className="text-sm text-slate-600">({professional.user.email})</span></label></li>)}</ul>{preview.professionals.length === 0 ? <p className="mt-2 text-sm text-slate-600">Nenhum profissional vinculado.</p> : null}</> : null}</> : null}{error ? <p role="alert" className="mt-4 text-red-700">{error}</p> : null}<div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} disabled={busy} className="rounded-lg border px-4 py-2">Cancelar</button><button type="button" onClick={() => void save()} disabled={busy || loading || (mode === "split" && !preview)} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Salvando…" : "Confirmar"}</button></div></div></div>;
}
