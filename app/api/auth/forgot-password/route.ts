import { NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/database/prisma";

export const runtime = "nodejs";

const GENERIC_MESSAGE = "Si un compte correspond à cette adresse, un lien de réinitialisation sera envoyé.";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();

    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Veuillez saisir une adresse e-mail valide." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) return NextResponse.json({ message: GENERIC_MESSAGE });

    const appUrl = process.env.APP_URL?.replace(/\/$/, "");
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!appUrl || !apiKey || !from) {
      console.error("Password reset email is not configured.");
      return NextResponse.json({ error: "La récupération par e-mail n'est pas encore configurée. Contactez l'assistance." }, { status: 503 });
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
      prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } }),
    ]);

    const resetUrl = `${appUrl}/auth/reset-password?token=${rawToken}`;
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [user.email],
        subject: "Réinitialisation de votre mot de passe NL-Agent",
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#171717"><h2>Réinitialiser votre mot de passe</h2><p>Vous avez demandé à modifier le mot de passe de votre compte NL-Agent.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Choisir un nouveau mot de passe</a></p><p>Ce lien expire dans 30 minutes et ne peut être utilisé qu'une seule fois.</p><p>Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p></div>`,
      }),
    });

    if (!emailResponse.ok) {
      await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
      console.error("Password reset email provider error:", await emailResponse.text());
      return NextResponse.json({ error: "L'envoi de l'e-mail a échoué. Réessayez plus tard." }, { status: 502 });
    }
    return NextResponse.json({ message: GENERIC_MESSAGE });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ error: "Une erreur est survenue. Réessayez plus tard." }, { status: 500 });
  }
}
