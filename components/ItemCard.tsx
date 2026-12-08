"use client";
import Link from "next/link";
import { ItemPhoto } from "./ItemPhoto";
import { QuantityStepper } from "./QuantityStepper";
import type { Item } from "@/lib/types";

export function ItemCard({ item, onChange }: { item: Item; onChange: (i: Item) => void }) {
  return (
    <li className="rounded-2xl border border-mint bg-white p-3 shadow-sm">
      <Link href={`/article/${item.id}`} className="flex items-start gap-3 active:opacity-70">
        <ItemPhoto url={item.photo_url} alt={item.name} className="size-16 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-base font-bold leading-tight text-forest">{item.name}</p>
          <p className="truncate text-sm text-pine">{item.brand || <span className="text-sage">Sans marque</span>}</p>
        </div>
      </Link>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col items-start gap-1">
          <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-pine">{item.department}</span>
          {item.event && (
            <span className="max-w-full truncate rounded-full border border-sage px-3 py-0.5 text-xs font-semibold text-teal">
              📅 {item.event}
            </span>
          )}
        </div>
        <QuantityStepper item={item} onChange={onChange} />
      </div>
    </li>
  );
}
