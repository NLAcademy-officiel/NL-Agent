/** Profil de l'utilisateur sur cet appareil (nom affiché et photo). */

export type Profile = { name: string; avatar?: string };

const KEY = "nl_agent_profile_v1";
const AVATAR_SIDE = 256;

export function loadProfile(): Profile {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;

    return {
      name: typeof parsed?.name === "string" ? parsed.name.slice(0, 40) : "",
      avatar:
        typeof parsed?.avatar === "string" && parsed.avatar.startsWith("data:image/")
          ? parsed.avatar
          : undefined,
    };
  } catch {
    return { name: "" };
  }
}

export function saveProfile(profile: Profile) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* stockage indisponible */
  }
}

/** Recadre l'image en carré et la réduit (JPEG) pour la garder dans le navigateur. */
export function resizeAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      reject(new Error("Format non pris en charge. Utilisez JPG, PNG ou WebP."));
      return;
    }

    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);

      const side = Math.min(image.width, image.height);
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIDE;
      canvas.height = AVATAR_SIDE;

      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Impossible de traiter cette image."));
        return;
      }

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, AVATAR_SIDE, AVATAR_SIDE);
      context.drawImage(
        image,
        (image.width - side) / 2,
        (image.height - side) / 2,
        side,
        side,
        0,
        0,
        AVATAR_SIDE,
        AVATAR_SIDE
      );

      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire cette image."));
    };

    image.src = url;
  });
}
