/**
 * Lightweight IndexedDB archive for keeping original uploaded files safely
 * without exceeding LocalStorage's 5 MB quota.
 */
const DB_NAME = 'cafe_inventory_file_archive_v1';
const STORE_NAME = 'original_files';
const DB_VERSION = 1;

interface StoredOriginalFile {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  savedAt: string;
  blob: Blob;
}

function openArchiveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB غير متاح في هذا المتصفح.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('تعذر فتح أرشيف الملفات الأصلي.'));
  });
}

export async function archiveOriginalFile(id: string, file: File): Promise<boolean> {
  try {
    const db = await openArchiveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredOriginalFile = {
        id,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        savedAt: new Date().toISOString(),
        blob: file,
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function downloadArchivedOriginalFile(id: string): Promise<boolean> {
  try {
    const db = await openArchiveDb();
    const record = await new Promise<StoredOriginalFile | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredOriginalFile | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record) return false;

    const url = URL.createObjectURL(record.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = record.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}
