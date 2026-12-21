export type QueuedScan = {
  submissionId: string;
  userId: string;
  projectId: string;
  pointId: string;
  qrToken?: string;
  manualReason?: string;
  shift: string;
  businessDate: string;
  note: string;
  photo: Blob | null;
  photoName: string;
  /** Giờ chụp đọc từ EXIF ảnh gốc (ảnh đã thu nhỏ không còn EXIF). */
  photoTakenAt?: number | null;
  /** Ảnh đã lên kho ở lần gửi trước: gửi lại dùng đúng ảnh đó, không tải thêm bản nữa. */
  photoKey?: string;
  /** Giờ bấm gửi trên máy: máy chủ dùng làm giờ quét, kể cả khi lượt được giữ lúc mất mạng. */
  createdAt: number;
  error: string;
};

const DB_NAME = "ap-field-queue";
const STORE = "scans";

function openQueue(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "submissionId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listQueuedScans(userId: string): Promise<QueuedScan[]> {
  const database = await openQueue();
  const rows = await requestToPromise(database.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<QueuedScan[]>);
  database.close();
  return rows.filter((row) => row.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveQueuedScan(item: QueuedScan): Promise<void> {
  const database = await openQueue();
  await requestToPromise(database.transaction(STORE, "readwrite").objectStore(STORE).put(item));
  database.close();
}

export async function removeQueuedScan(submissionId: string): Promise<void> {
  const database = await openQueue();
  await requestToPromise(database.transaction(STORE, "readwrite").objectStore(STORE).delete(submissionId));
  database.close();
}

export type DeliveryResult = { state: "sent" | "duplicate" | "blocked" | "waiting"; error?: string; recent?: boolean; flags?: string[] };

/** Gửi một lượt quét. Khi ảnh đã lên kho, `item.photoKey` được ghi vào chính `item`, để lần lưu lại hàng đợi giữ nó. */
export async function deliverScan(item: QueuedScan): Promise<DeliveryResult> {
  try {
    let photoKey = item.photoKey || "";
    if (!photoKey && item.photo && item.photo.size > 0) {
      const body = new FormData();
      body.set("projectId", item.projectId);
      body.set("capturedAt", String(item.createdAt));
      if (item.photoTakenAt) body.set("takenAt", String(item.photoTakenAt));
      body.set("file", new File([item.photo], item.photoName || "anh.jpg", { type: item.photo.type || "application/octet-stream" }));
      const uploaded = await fetch("/api/field-photo", { method: "POST", body, credentials: "same-origin" });
      const upload = (await uploaded.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!uploaded.ok || !upload.key) {
        if (uploaded.status >= 500) return { state: "waiting" };
        return { state: "blocked", error: upload.error || "Không lưu được ảnh." };
      }
      photoKey = upload.key;
      item.photoKey = photoKey;
    }
    const response = await fetch("/api/work", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        moduleId: "patrol-field",
        projectId: item.projectId,
        action: "scan.create",
        payload: {
          pointId: item.pointId,
          qrToken: item.qrToken || "",
          manualReason: item.qrToken ? "" : item.manualReason || "",
          shift: item.shift,
          businessDate: item.businessDate,
          submissionId: item.submissionId,
          note: item.note,
          photoKey,
          scannedAt: item.createdAt,
        },
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string; duplicate?: boolean; recent?: boolean; flags?: string[] };
    if (response.ok) return { state: data.duplicate ? "duplicate" : "sent", recent: Boolean(data.recent), flags: Array.isArray(data.flags) ? data.flags : [] };
    if (response.status >= 500) return { state: "waiting" };
    return { state: "blocked", error: data.error || "Không gửi được lượt quét." };
  } catch {
    return { state: "waiting" };
  }
}

let flushing: Promise<void> | null = null;

export function flushQueuedScans(userId: string, includeBlocked = false): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const rows = await listQueuedScans(userId);
    for (const row of rows) {
      if (row.error && !includeBlocked) continue;
      const result = await deliverScan(row);
      if (result.state === "sent" || result.state === "duplicate") await removeQueuedScan(row.submissionId);
      else if (result.state === "blocked") await saveQueuedScan({ ...row, error: result.error || "Không gửi được lượt quét." });
      else await saveQueuedScan({ ...row, error: "" });
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}
