// Đọc thời điểm chụp (EXIF DateTimeOriginal, hoặc DateTime) từ ảnh JPEG.
// EXIF không ghi múi giờ: coi là giờ Việt Nam. Trả null nếu ảnh không có.

const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATETIME_ORIGINAL = 0x9003;

function parseStamp(text: string) {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(text);
  if (!match) return null;
  const at = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}+07:00`);
  return Number.isFinite(at) ? new Date(at) : null;
}

export function jpegTakenAt(bytes: Uint8Array): Date | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) return null;
    const size = view.getUint16(offset + 2);
    if (size < 2) return null;
    const start = offset + 4;
    if (marker === 0xe1 && start + 6 <= bytes.length && String.fromCharCode(...bytes.subarray(start, start + 4)) === "Exif") {
      return readTiff(view, start + 6, Math.min(bytes.length, offset + 2 + size));
    }
    offset += 2 + size;
  }
  return null;
}

function readTiff(view: DataView, tiff: number, limit: number): Date | null {
  if (tiff + 8 > limit) return null;
  const order = view.getUint16(tiff);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return null;
  const u16 = (at: number) => view.getUint16(at, little);
  const u32 = (at: number) => view.getUint32(at, little);
  const ascii = (entry: number) => {
    const count = u32(entry + 4);
    const at = count <= 4 ? entry + 8 : tiff + u32(entry + 8);
    if (at < tiff || at + count > limit || count > 64) return "";
    let text = "";
    for (let i = 0; i < count; i += 1) {
      const code = view.getUint8(at + i);
      if (!code) break;
      text += String.fromCharCode(code);
    }
    return text;
  };
  const readIfd = (ifd: number) => {
    const found: Record<number, string | number> = {};
    if (ifd < tiff || ifd + 2 > limit) return found;
    const entries = u16(ifd);
    for (let i = 0; i < entries && i < 200; i += 1) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > limit) break;
      const tag = u16(entry);
      if (tag === TAG_DATETIME || tag === TAG_DATETIME_ORIGINAL) found[tag] = ascii(entry);
      if (tag === TAG_EXIF_IFD) found[tag] = u32(entry + 8);
    }
    return found;
  };
  const first = readIfd(tiff + u32(tiff + 4));
  const exifOffset = typeof first[TAG_EXIF_IFD] === "number" ? tiff + Number(first[TAG_EXIF_IFD]) : 0;
  const exif = exifOffset ? readIfd(exifOffset) : {};
  const original = typeof exif[TAG_DATETIME_ORIGINAL] === "string" ? parseStamp(String(exif[TAG_DATETIME_ORIGINAL])) : null;
  if (original) return original;
  return typeof first[TAG_DATETIME] === "string" ? parseStamp(String(first[TAG_DATETIME])) : null;
}

/** Ảnh có EXIF lệch quá xa thời điểm quét thì coi là ảnh cũ (lấy từ thư viện). */
export const PHOTO_MAX_GAP_MIN = 15;
export function photoTooOld(takenAt: Date | null, capturedAt: Date) {
  if (!takenAt) return false;
  return Math.abs(capturedAt.getTime() - takenAt.getTime()) > PHOTO_MAX_GAP_MIN * 60 * 1000;
}
