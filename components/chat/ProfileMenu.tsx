"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  IconClose,
  IconDashboard,
  IconEdit,
  IconImage,
  IconLogout,
  IconUpgrade,
  IconUser,
} from "@/components/chat/icons";
import { loadProfile, resizeAvatar, saveProfile, type Profile } from "@/lib/chat/profile";

export type SessionUser = { name?: string | null; email?: string | null };

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part.charAt(0).toUpperCase());

  return letters.join("") || "NL";
}

function Avatar({ name, avatar, size }: { name: string; avatar?: string; size: number }) {
  if (avatar) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatar}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-brand-500/20 font-semibold text-brand-200"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initialsOf(name)}
    </span>
  );
}

export function ProfileMenu({ loggedIn, user }: { loggedIn: boolean; user: SessionUser | null }) {
  const [profile, setProfile] = useState<Profile>({ name: "" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftAvatar, setDraftAvatar] = useState<string | undefined>(undefined);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setProfile(loadProfile());
  }, []);

  const fallbackName =
    user?.name?.trim() || user?.email?.split("@")[0] || (loggedIn ? "Mon compte" : "Visiteur");
  const displayName = profile.name.trim() || fallbackName;
  const subtitle = loggedIn ? user?.email ?? "Compte NL Agent" : "Sans compte";
  const upgradeHref = loggedIn ? "/dashboard/abonnement" : "/auth/register";

  function openEditor() {
    setDraftName(profile.name || (loggedIn ? fallbackName : ""));
    setDraftAvatar(profile.avatar);
    setError("");
    setEditing(true);
    setMenuOpen(false);
  }

  async function onPickPhoto(file: File | undefined) {
    if (!file) return;

    try {
      setError("");
      setDraftAvatar(await resizeAvatar(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'utiliser cette photo.");
    }
  }

  function save() {
    const next: Profile = { name: draftName.trim().slice(0, 40), avatar: draftAvatar };

    setProfile(next);
    saveProfile(next);
    setEditing(false);
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* la redirection ci-dessous recharge de toute façon l'accueil */
    }

    window.location.href = "/";
  }

  const itemClass =
    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/85 transition hover:bg-white/5";

  return (
    <div className="relative">
      {menuOpen && (
        <>
          <button
            type="button"
            aria-label="Fermer le menu du profil"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setMenuOpen(false)}
          />

          <div className="absolute bottom-full left-0 right-0 z-20 mb-2 rounded-2xl border border-white/10 bg-[#121827] p-1.5 shadow-2xl">
            <button type="button" onClick={openEditor} className={itemClass}>
              <IconEdit className="h-5 w-5 text-white/60" />
              Modifier le profil
            </button>

            <Link href={upgradeHref} className={itemClass}>
              <IconUpgrade className="h-5 w-5 text-white/60" />
              Mettre à niveau
            </Link>

            {loggedIn ? (
              <>
                <Link href="/dashboard" className={itemClass}>
                  <IconDashboard className="h-5 w-5 text-white/60" />
                  Mon espace
                </Link>
                <button type="button" onClick={logout} disabled={loggingOut} className={itemClass}>
                  <IconLogout className="h-5 w-5 text-white/60" />
                  {loggingOut ? "Déconnexion…" : "Se déconnecter"}
                </button>
              </>
            ) : (
              <>
                <Link href="/auth/login" className={itemClass}>
                  <IconUser className="h-5 w-5 text-white/60" />
                  Se connecter
                </Link>
                <Link href="/auth/register" className={itemClass}>
                  <IconUser className="h-5 w-5 text-white/60" />
                  Créer un compte
                </Link>
              </>
            )}
          </div>
        </>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-label="Ouvrir le menu du profil"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/5"
        >
          <Avatar name={displayName} avatar={profile.avatar} size={38} />

          <span className="min-w-0">
            <span className="block truncate text-[14.5px] font-medium text-white">{displayName}</span>
            <span className="block truncate text-xs text-white/40">{subtitle}</span>
          </span>
        </button>

        <Link
          href={upgradeHref}
          className="shrink-0 rounded-full border border-brand-400/40 px-3 py-1.5 text-xs font-medium text-brand-200 transition hover:bg-brand-500/10"
        >
          Mettre à niveau
        </Link>
      </div>

      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modifier le profil"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-semibold text-white">Votre profil</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Fermer"
                className="rounded-lg p-1.5 text-white/50 transition hover:bg-white/5 hover:text-white"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <Avatar name={draftName || displayName} avatar={draftAvatar} size={96} />

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white transition hover:border-brand-400/60 hover:bg-white/5"
                >
                  <IconImage className="h-4 w-4" />
                  {draftAvatar ? "Changer la photo" : "Ajouter une photo"}
                </button>

                {draftAvatar && (
                  <button
                    type="button"
                    onClick={() => setDraftAvatar(undefined)}
                    className="rounded-xl px-3 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white"
                  >
                    Retirer
                  </button>
                )}
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => {
                  void onPickPhoto(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />

              {error && (
                <p className="mt-3 text-center text-sm text-red-300" role="alert">
                  {error}
                </p>
              )}
            </div>

            <label htmlFor="profile-name" className="mt-6 block text-sm font-medium text-white/80">
              Nom affiché
            </label>
            <input
              id="profile-name"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value.slice(0, 40))}
              placeholder="Votre nom"
              autoComplete="off"
              className="mt-2 w-full rounded-xl border border-white/10 bg-ink px-4 py-3 text-[16px] text-white outline-none placeholder:text-white/30 focus:border-brand-500"
            />

            <p className="mt-3 text-xs leading-5 text-white/35">
              Votre photo et votre nom restent sur cet appareil.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl px-4 py-2.5 text-sm text-white/70 transition hover:bg-white/5 hover:text-white"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={save}
                className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
