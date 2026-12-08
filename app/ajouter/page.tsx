"use client";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { ItemForm } from "@/components/ItemForm";
import { useToast } from "@/components/Toast";

export default function AddItemPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Header title="Nouvel article" backHref="/inventaire" />
      <main className="mx-auto max-w-xl px-4 pb-safe pt-4">
        <ItemForm
          submitLabel="Ajouter à l'inventaire"
          onSaved={(item) => {
            toast(`« ${item.name} » ajouté`);
            router.push("/inventaire");
          }}
        />
      </main>
    </>
  );
}
