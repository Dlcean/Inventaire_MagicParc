"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";

type Props = {
  currentUrl: string | null;
  file: File | null;
  removed: boolean;
  onPick: (file: File | null) => void;
  onRemove: () => void;
};

export function PhotoPicker({ currentUrl, file, removed, onPick, onRemove }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? (removed ? null : currentUrl);

  function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) onPick(f);
    e.target.value = "";
  }

  return (
    <div className="space-y-3">
      {shown ? (
        <div className="relative overflow-hidden rounded-2xl border-2 border-mint bg-white">
          <img src={shown} alt="Aperçu de la photo" className="aspect-[4/3] w-full object-cover" />
          <button
            type="button"
            onClick={() => (file ? onPick(null) : onRemove())}
            className="absolute right-2 top-2 rounded-xl bg-forest/85 px-3 py-2 text-sm font-semibold text-white active:bg-forest"
          >
            Retirer
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="grid aspect-[4/3] w-full place-items-center rounded-2xl border-2 border-dashed border-sage bg-white text-pine active:bg-mint"
        >
          <span className="flex flex-col items-center gap-2">
            <svg viewBox="0 0 24 24" className="size-12" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 7h3l2-2h6l2 2h3v12H4z" strokeLinejoin="round" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            <span className="font-semibold">Aucune photo</span>
          </span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-pine px-3 font-semibold text-white active:bg-forest"
        >
          📷 Prendre une photo
        </button>
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-pine bg-white px-3 font-semibold text-pine active:bg-mint"
        >
          🖼️ Galerie
        </button>
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} />
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={handle} />
    </div>
  );
}
