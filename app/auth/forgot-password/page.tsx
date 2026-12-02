"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setMessage(""); setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Impossible d'envoyer la demande.");
      else setMessage(data.message);
    } catch {
      setError("Impossible de contacter le serveur. Réessayez.");
    } finally { setLoading(false); }
  }

  return (
    <Card className="border-0 bg-transparent p-0 shadow-none">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Mot de passe oublié ?</h1>
        <p className="mt-2 text-sm text-white/50">Saisissez l'adresse e-mail associée à votre compte NL-Agent.</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <Label htmlFor="email">Adresse e-mail</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="vous@entreprise.com" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} />
        </div>
        {error && <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
        {message && <div role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{message}</div>}
        <Button type="submit" className="w-full" disabled={loading}>{loading ? "Envoi..." : "Envoyer le lien"}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-white/60"><Link href="/auth/login" className="text-brand-400 hover:text-brand-300">Retour à la connexion</Link></p>
    </Card>
  );
}
