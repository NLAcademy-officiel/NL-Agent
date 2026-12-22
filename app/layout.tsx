import type { Metadata } from "next";
import "./globals.css";
import { VisitTracker } from "@/components/analytics/VisitTracker";

export const metadata: Metadata = {
  title: {
    default: "NL Agent — Votre agent commercial IA",
    template: "%s · NL Agent",
  },
  description:
    "NL Agent permet aux entreprises de créer un agent IA commercial : réponses aux prospects, présentation des offres, qualification, relances et statistiques commerciales.",
  verification: {
    google: "pngFQM0JjjwcgpA2LfLHercYjUIYxAb0Jew9O_7b8Cg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className="dark">
      <body>
        <VisitTracker />
        {children}
      </body>
    </html>
  );
}
