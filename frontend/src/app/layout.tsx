import type { Metadata, Viewport } from "next";
import "./globals.css";
import EnglishTranslationProvider from "@/components/EnglishTranslationProvider";
import IpcGateProvider from "@/components/IpcGateProvider";

export const metadata: Metadata = {
  title: "rhelo — bible study engine",
  description: "A high-fidelity, local-first Bible study search engine and exegesis machine.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/rhelo-app-icon-1024.png", sizes: "1024x1024", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="bg-slate-50 text-slate-900 font-sans antialiased text-base selection:bg-blue-100 selection:text-blue-900 min-h-full flex flex-col">
        <IpcGateProvider>
          <EnglishTranslationProvider>{children}</EnglishTranslationProvider>
        </IpcGateProvider>
      </body>
    </html>
  );
}
