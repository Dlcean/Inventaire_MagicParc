"use client";

import { useCallback, useRef, useState } from "react";
import { Camera, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/fnb/ui/button";
import { api } from "@/lib/fnb/client-api";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/fnb/upload-limits";
import { cn } from "@/lib/fnb/utils";

export type ExtractedSessionSummary = { id: string; supplierName?: string; deliveryNoteNumber?: string; lineCount: number };

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xlsm,.csv,application/pdf,image/*";

/**
 * Réduit une photo (souvent 4-12 Mo sur tablette) à ~2000 px de côté en JPEG :
 * suffisant pour la lecture par Claude et sous la limite de 4,5 Mo de Vercel.
 */
async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  if (file.size < 1.5 * 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Compression impossible"))), "image/jpeg", 0.85),
  );
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

export function UploadZone({
  sessionId,
  onExtracted,
  compact = false,
}: {
  /** Si fourni : ré-upload d'un document modifié pour cette session (nouvelle version). */
  sessionId?: string;
  onExtracted: (sessions: ExtractedSessionSummary[]) => void;
  compact?: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback(
    async (raw: File) => {
      setError(null);
      try {
        setBusy("Préparation du fichier…");
        const file = await compressImage(raw);
        // Contrôle avant envoi : au-delà, Vercel rejette la requête sans message exploitable.
        if (file.size > MAX_UPLOAD_BYTES) throw new Error(tooLargeMessage(raw.name, file.size));
        const form = new FormData();
        form.append("file", file);
        if (sessionId) form.append("sessionId", sessionId);
        setBusy("Extraction par l'IA en cours… (jusqu'à 1 minute)");
        const { sessions } = await api<{ sessions: ExtractedSessionSummary[] }>("/api/fnb/extract", { method: "POST", body: form });
        onExtracted(sessions);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    },
    [onExtracted, sessionId],
  );

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void handleFile(f);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed bg-card text-center transition-colors",
          compact ? "p-6" : "p-10 md:p-14",
          dragging && "border-primary bg-accent",
          busy && "pointer-events-none opacity-70",
        )}
      >
        {busy ? (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="font-medium">{busy}</p>
          </>
        ) : (
          <>
            <FileUp className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="font-medium">{sessionId ? "Déposer le document modifié" : "Déposer un bon de livraison"}</p>
              <p className="text-sm text-muted-foreground">PDF, photo (JPG, PNG) ou Excel récapitulatif — max 4,4 Mo (les photos sont réduites automatiquement)</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button size="lg" onClick={() => fileInput.current?.click()}>
                <FileUp /> Choisir un fichier
              </Button>
              <Button size="lg" variant="outline" onClick={() => cameraInput.current?.click()}>
                <Camera /> Prendre une photo
              </Button>
            </div>
          </>
        )}
        <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={onInput} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={onInput} />
      </div>
      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}
