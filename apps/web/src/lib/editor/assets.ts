export const MAX_ASSET_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];

/** An image the editor holds in the browser. It is only uploaded when the PDF is saved. */
export interface Asset {
  id: string;
  kind: "image" | "signature";
  name: string;
  blob: Blob;
  /** A browser-only address for showing the image. */
  url: string;
  /** Natural size in pixels, with any phone-photo rotation applied. */
  width: number;
  height: number;
}

/** Returns a message if the file can't be used, or null if it can. */
export function checkImageFile(file: Pick<File, "name" | "type" | "size">): string | null {
  const name = file.name.toLowerCase();
  const typeOk = ACCEPTED_TYPES.includes(file.type) || (file.type === "" && EXTENSIONS.some((extension) => name.endsWith(extension)));
  if (!typeOk) return "Please choose a PNG, JPG or WebP image.";
  if (file.size === 0) return "This image is empty.";
  if (file.size > MAX_ASSET_BYTES) return "This image is larger than the 25 MB limit.";
  return null;
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This image couldn't be read. It may be damaged."));
    image.src = url;
  });
}

let counter = 0;

export async function createAsset(blob: Blob, name: string, kind: Asset["kind"]): Promise<Asset> {
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImageElement(url);
    if (image.naturalWidth < 1 || image.naturalHeight < 1) throw new Error("This image has no size.");
    return { id: `asset-${(counter += 1)}`, kind, name, blob, url, width: image.naturalWidth, height: image.naturalHeight };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}