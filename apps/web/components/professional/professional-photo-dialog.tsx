"use client";

import { useEffect, useRef, useState } from "react";

export function ProfessionalPhotoDialog({ src, editing, onClose, onCrop }: { src: string; editing: boolean; onClose: () => void; onCrop: (file: File) => void }) {
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [error, setError] = useState("");
  const image = useRef<HTMLImageElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const minSide = Math.min(size.width, size.height);
  const cropSide = minSide / zoom;
  const left = (size.width - cropSide) * (x + 100) / 200;
  const top = (size.height - cropSide) * (y + 100) / 200;

  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  function confirm() {
    if (!image.current || !cropSide) { setError("Aguarde a imagem carregar."); return; }
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) { setError("Não foi possível preparar a imagem."); return; }
    try {
      context.drawImage(image.current, left, top, cropSide, cropSide, 0, 0, 512, 512);
      canvas.toBlob((blob) => { if (!blob) { setError("Não foi possível preparar a imagem."); return; } onCrop(new File([blob], "foto-profissional.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.9);
    } catch { setError("Não foi possível preparar a imagem. Escolha outra foto."); }
  }
  const previewStyle = cropSide ? { width: `${size.width / cropSide * 100}%`, height: `${size.height / cropSide * 100}%`, left: `${-left / cropSide * 100}%`, top: `${-top / cropSide * 100}%` } : undefined;
  return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="photo-dialog-title"><div className="my-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl sm:p-7"><h2 id="photo-dialog-title" className="text-xl font-bold text-slate-950">{editing ? "Ajuste sua foto" : "Sua foto profissional"}</h2><p className="mt-2 text-sm text-slate-600">{editing ? "Use os controles para aproximar e posicionar a imagem. A prévia mostra como ela ficará no perfil." : "Esta é a imagem salva no seu perfil."}</p>{editing ? <div className="relative mx-auto mt-5 aspect-square w-full max-w-72 overflow-hidden rounded-full bg-slate-100"><img ref={image} src={src} alt="Prévia do enquadramento" onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} onError={() => setError("Não foi possível abrir esta imagem. Escolha outra foto.")} className="absolute max-w-none" style={previewStyle} /></div> : <div className="mt-5 flex justify-center"><img src={src} alt="Foto profissional ampliada" className="max-h-80 max-w-full rounded-2xl object-contain" /></div>}{editing ? <div className="mt-5 space-y-3"><label className="block text-sm font-semibold text-slate-800">Aproximar<input className="mt-2 w-full" type="range" min="1" max="3" step="0.05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label><label className="block text-sm font-semibold text-slate-800">Mover para os lados<input className="mt-2 w-full" type="range" min="-100" max="100" value={x} onChange={(event) => setX(Number(event.target.value))} /></label><label className="block text-sm font-semibold text-slate-800">Mover para cima ou para baixo<input className="mt-2 w-full" type="range" min="-100" max="100" value={y} onChange={(event) => setY(Number(event.target.value))} /></label></div> : null}{error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}<div className="mt-5 flex flex-wrap justify-end gap-3"><button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700">{editing ? "Cancelar" : "Fechar"}</button>{editing ? <button type="button" disabled={!cropSide} onClick={confirm} className="min-h-11 rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Usar esta foto</button> : null}</div></div></div>;
}
