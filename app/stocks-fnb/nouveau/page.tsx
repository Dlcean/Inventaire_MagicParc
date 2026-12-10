"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Stepper } from "@/components/fnb/StatusBadges";
import { UploadZone, type ExtractedSessionSummary } from "@/components/fnb/UploadZone";
import { Button } from "@/components/fnb/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/fnb/ui/card";

export default function UploadPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<ExtractedSessionSummary[] | null>(null);

  const onExtracted = (s: ExtractedSessionSummary[]) => {
    // Un seul bon : on enchaîne directement sur la réconciliation (le matching démarre automatiquement).
    if (s.length === 1) router.push(`/stocks-fnb/${s[0].id}?autoMatch=1`);
    else setSessions(s);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h2 className="text-2xl font-extrabold text-pine">Nouveau bon de livraison</h2>
        <Stepper current={sessions ? 1 : 0} />
      </div>

      {!sessions ? (
        <UploadZone onExtracted={onExtracted} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{sessions.length} livraisons détectées dans le fichier</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((s) => (
              <Link key={s.id} href={`/stocks-fnb/${s.id}?autoMatch=1`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-accent">
                <span>
                  <strong>{s.supplierName ?? "Fournisseur inconnu"}</strong> · BL {s.deliveryNoteNumber ?? "sans numéro"} · {s.lineCount} ligne(s)
                </span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ))}
            <Button variant="outline" className="mt-2" onClick={() => setSessions(null)}>
              Charger un autre fichier
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
