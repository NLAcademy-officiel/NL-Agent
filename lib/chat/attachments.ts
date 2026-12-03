import { newId, type Attachment } from "@/lib/chat/storage";

export const MAX_ATTACHMENTS = 4;
export const MAX_TEXT_CHARS = 8000;

const MAX_IMAGE_SIDE = 1280;
const MAX_IMAGE_CHARS = 850_000;
const MAX_TEXT_FILE_BYTES = 400_000;

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "csv", "tsv", "json", "xml", "html", "htm", "css", "js", "jsx",
  "ts", "tsx", "py", "php", "java", "c", "cpp", "cs", "go", "rb", "sql", "yml",
  "yaml", "log", "ini", "env", "sh", "vtt", "srt",
]);

export const ACCEPT_ATTRIBUTE =
  "image/jpeg,image/png,image/webp," +
  Array.from(TEXT_EXTENSIONS)
    .map((ext) => `.${ext}`)
    .join(",");

export const UNSUPPORTED_MESSAGE =
  "Ce type de fichier n'est pas encore pris en charge. Formats acceptés : photos (JPG, PNG, WebP) et fichiers texte (TXT, MD, CSV, JSON, code…).";

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire cette image."));
    };

    image.src = url;
  });
}

async function processImage(file: File): Promise<Attachment> {
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de traiter cette image.");

  // Fond blanc pour les PNG transparents.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);

  while (dataUrl.length > MAX_IMAGE_CHARS && quality > 0.35) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }

  if (dataUrl.length > MAX_IMAGE_CHARS) {
    throw new Error("Cette image est trop lourde. Essayez une image plus petite.");
  }

  return { id: newId("a"), kind: "image", name: file.name || "photo.jpg", dataUrl };
}

async function processTextFile(file: File): Promise<Attachment> {
  if (file.size > MAX_TEXT_FILE_BYTES) {
    throw new Error("Ce fichier est trop volumineux (400 Ko maximum).");
  }

  const text = (await file.text()).replace(/\u0000/g, "").trim();

  if (!text) throw new Error("Ce fichier est vide.");

  return { id: newId("a"), kind: "text", name: file.name, text: text.slice(0, MAX_TEXT_CHARS) };
}

/** Transforme un fichier choisi par l'utilisateur en pièce jointe, ou lève une erreur lisible. */
export async function processFile(file: File): Promise<Attachment> {
  if (file.type.startsWith("image/")) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      throw new Error("Format d'image non pris en charge. Utilisez JPG, PNG ou WebP.");
    }

    return processImage(file);
  }

  if (TEXT_EXTENSIONS.has(extensionOf(file.name)) || file.type.startsWith("text/")) {
    return processTextFile(file);
  }

  throw new Error(UNSUPPORTED_MESSAGE);
}
