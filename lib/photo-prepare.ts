// Chuẩn bị ảnh hiện trường trên máy trước khi tải lên: ảnh điện thoại thường 4–12 MB,
// vượt giới hạn 5 MB của kho và chậm trên 4G. Ảnh lớn được thu về cạnh dài 1920 px, JPEG.
// Vẽ lại bằng canvas làm mất EXIF, nên giờ chụp ghi trong ảnh gốc được đọc trước và gửi kèm.
import { jpegTakenAt } from "./photo-exif";

export const PHOTO_MAX_EDGE = 1920;
/** Ảnh nhỏ hơn mức này và không quá to về kích thước thì gửi nguyên bản. */
export const PHOTO_KEEP_BYTES = 1.5 * 1024 * 1024;

export type PreparedPhoto = { blob: Blob; name: string; takenAt: number | null };

/** Cạnh mới khi thu nhỏ để cạnh dài nhất không quá `max`. */
export function fitSize(width: number, height: number, max = PHOTO_MAX_EDGE) {
  const longest = Math.max(width, height);
  if (!(longest > max)) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function readTakenAt(file: Blob): Promise<number | null> {
  try {
    // EXIF nằm ở đầu tệp JPEG; 256 KB là đủ cho cả ảnh có ảnh thu nhỏ nhúng kèm.
    const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    const taken = jpegTakenAt(head);
    return taken ? taken.getTime() : null;
  } catch {
    return null;
  }
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob), "image/jpeg", quality));
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const takenAt = await readTakenAt(file);
  const original: PreparedPhoto = { blob: file, name: file.name || "anh.jpg", takenAt };
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return original;
  let bitmap: ImageBitmap | null = null;
  try {
    // Trình duyệt mới xoay ảnh theo EXIF khi giải mã, nên ảnh vẽ lại không bị nằm ngang.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const size = fitSize(bitmap.width, bitmap.height);
    if (file.size <= PHOTO_KEEP_BYTES && size.width === bitmap.width && size.height === bitmap.height) return original;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return original;
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    let blob = await canvasBlob(canvas, 0.82);
    if (blob && blob.size > 4 * 1024 * 1024) blob = await canvasBlob(canvas, 0.6);
    if (!blob || blob.size >= file.size) return original;
    return { blob, name: (file.name || "anh").replace(/\.[^.]*$/, "") + ".jpg", takenAt };
  } catch {
    return original;
  } finally {
    bitmap?.close();
  }
}
