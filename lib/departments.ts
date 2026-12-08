export const DEPARTMENTS = ["Opérations", "Activités", "F&B", "Events", "Technique", "Autre"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export function isDepartment(v: unknown): v is Department {
  return typeof v === "string" && (DEPARTMENTS as readonly string[]).includes(v);
}
