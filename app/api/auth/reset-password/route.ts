import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { hashPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/database/prisma";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const token = String(body.token ?? "");
    const password = String(body.password ?? "");

    if (!/^[a-f0-9]{64}$/.test(token)) {
      return NextResponse.json({ error: "Ce lien de réinitialisation est invalide ou expiré." }, { status: 400 });
    }
    if (password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "Le nouveau mot de passe doit contenir entre 10 et 128 caractères." }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const passwordHash = await hashPassword(password);
    const now = new Date();

    const changed = await prisma.$transaction(async (tx) => {
      const resetToken = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, expiresAt: true, usedAt: true },
      });
      if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= now) return false;

      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return false;

      await tx.user.update({ where: { id: resetToken.userId }, data: { passwordHash } });
      await tx.passwordResetToken.deleteMany({ where: { userId: resetToken.userId, id: { not: resetToken.id } } });
      return true;
    });

    if (!changed) return NextResponse.json({ error: "Ce lien de réinitialisation est invalide ou expiré." }, { status: 400 });
    return NextResponse.json({ success: true, message: "Votre mot de passe a été modifié. Vous pouvez vous connecter." });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Une erreur est survenue. Réessayez plus tard." }, { status: 500 });
  }
}
