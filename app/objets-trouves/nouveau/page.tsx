"use client";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { LostItemForm } from "@/components/LostItemForm";
import { useToast } from "@/components/Toast";
import { objets } from "@/lib/client";

export default function NewLostItemPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Header title="Nouvel objet trouvé" backHref="/objets-trouves" />
      <main className="mx-auto max-w-xl px-4 pb-safe pt-4">
        <LostItemForm
          submitLabel="Enregistrer l'objet"
          onSave={async (d) => {
            const item = await objets.create(d);
            toast(`« ${item.name} » enregistré`);
            router.push("/objets-trouves");
          }}
        />
      </main>
    </>
  );
}
