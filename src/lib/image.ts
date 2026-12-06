/** Réduit une photo de téléphone (souvent 4 Mo) à ~1280 px en JPEG avant l'envoi. */
export async function shrinkPhoto(file: File, max = 1280): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("Photo illisible"))), "image/jpeg", 0.82));
  } finally { URL.revokeObjectURL(url); }
}

/** Logo : carré ou rectangle, 400 px max, garde la transparence (WebP, ou PNG si le navigateur ne sait pas). */
export async function shrinkLogo(file: File, max = 400): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("Image illisible"))), "image/webp", 0.9));
  } catch { throw new Error("Cette image ne peut pas être lue. Essayez une photo JPG ou PNG."); }
  finally { URL.revokeObjectURL(url); }
}
