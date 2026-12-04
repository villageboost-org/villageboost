// Shrinks an image in the browser before upload: scales it down to fit
// within maxWidth × maxHeight (never up) and re-encodes it as WebP.
// A 5 MB phone photo typically comes out at 200–400 KB.
//
// Browser-only: uses createImageBitmap and <canvas>.

type Options = {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0–1. 0.82 is visually close to the original for photos
};

export async function compressImage(
  file: File,
  { maxWidth = 1920, maxHeight = 1080, quality = 0.82 }: Options = {},
): Promise<File> {
  const bitmap = await createImageBitmap(file);

  // Scale down to fit inside the box, keeping the shape. Never scale up.
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file; // canvas unavailable: upload the original instead
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close(); // free the decoded image's memory

  // Older Safari can't encode WebP and quietly returns a PNG instead,
  // which is often bigger than the original. Fall back to JPEG there.
  let blob = await canvasToBlob(canvas, "image/webp", quality);
  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, "image/jpeg", quality);
  }

  // Keep the original if compressing didn't help (e.g. an already-small file)
  if (!blob || blob.size >= file.size) return file;

  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "") || "cover";
  return new File([blob], `${baseName}.${extension}`, { type: blob.type });
}

// canvas.toBlob uses a callback; this wraps it so it can be awaited.
function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}
