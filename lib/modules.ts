/**
 * Modules de l'application (menu d'accueil + onglets).
 * Pour ajouter un module : ajouter une entrée ici, puis créer sa page dans app/<href>/page.tsx.
 */
export type ModuleId = "objets" | "inventaire" | "bons" | "stocksfnb";

export type AppModule = {
  id: ModuleId;
  href: string;
  icon: string; // emoji affiché dans la tuile
  label: string;
  /** Libellé court pour la barre d'onglets (sinon label) */
  shortLabel?: string;
  description: string;
  /** Couleur de fond de l'icône (charte Magic Parc) */
  tint: string;
  /** Protégé par le mot de passe administrateur */
  locked?: boolean;
};

export const MODULES: AppModule[] = [
  {
    id: "objets",
    href: "/objets-trouves",
    icon: "🔍",
    label: "Objets trouvés",
    description: "Objets perdus et récupérés",
    tint: "#bddad5",
  },
  {
    id: "inventaire",
    href: "/inventaire",
    icon: "📦",
    label: "Inventaire",
    description: "Matériel par département",
    tint: "#7db8b4",
  },
  {
    id: "bons",
    href: "/bons-cadeaux",
    icon: "🎁",
    label: "Bons Cadeaux",
    description: "Accès administrateur",
    tint: "#2a7e74",
    locked: true,
  },
  {
    id: "stocksfnb",
    href: "/stocks-fnb",
    icon: "🍽️",
    label: "Gestion des Stocks F&B",
    shortLabel: "Stocks F&B",
    description: "Bons de livraison → Odoo · Accès administrateur",
    tint: "#014c45",
    locked: true,
  },
];
