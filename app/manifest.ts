import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "App interne - Magic Parc",
    short_name: "Magic Parc",
    description: "Application interne de l’équipe Magic Parc, Rennaz",
    lang: "fr-CH",
    start_url: "/objets-trouves",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f9f8",
    theme_color: "#002f29",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
