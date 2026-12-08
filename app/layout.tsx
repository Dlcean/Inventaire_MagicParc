import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/Toast";
import { ServiceWorker } from "@/components/ServiceWorker";
import { AccessGuard } from "@/components/AccessGuard";
import "./globals.css";

export const metadata: Metadata = {
  title: "App interne - Magic Parc",
  description: "Application interne de l’équipe Magic Parc, Rennaz",
  applicationName: "App interne - Magic Parc",
  appleWebApp: { capable: true, title: "App interne - Magic Parc", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#002f29",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-CH">
      <body className="min-h-dvh">
        <ToastProvider>
          <AccessGuard>{children}</AccessGuard>
        </ToastProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
