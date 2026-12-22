"use client";

import { useEffect } from "react";

/** Compte une visite par session de navigation (identifiant anonyme conservé sur l'appareil). */
export function VisitTracker() {
  useEffect(() => {
    try {
      const path = window.location.pathname;
      if (path.startsWith("/admin") || path.startsWith("/dashboard")) return;
      if (sessionStorage.getItem("nl_visit_sent")) return;

      let visitorId = localStorage.getItem("nl_vid");

      if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem("nl_vid", visitorId);
      }

      sessionStorage.setItem("nl_visit_sent", "1");

      void fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId, path }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      /* stockage indisponible : la visite n'est simplement pas comptée */
    }
  }, []);

  return null;
}
