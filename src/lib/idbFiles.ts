const DB_NAME = 'tapp_local_files_db';
const STORE_NAME = 'files';
const DB_VERSION = 1;

interface StoredFileRecord {
  key: string;
  fileName: string;
  blob: Blob;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu tệp cục bộ (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Không thể mở bộ nhớ tệp cục bộ.'));
  });
}

export async function saveLocalApkFile(file: File): Promise<string> {
  const db = await openDb();
  const key = `file-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const record: StoredFileRecord = {
    key,
    fileName: file.name,
    blob: file,
    createdAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error || new Error('Không thể lưu tệp vào trình duyệt.'));
  });

  return `idb://${key}/${encodeURIComponent(file.name)}`;
}

export function parseIdbUrl(
  url: string
): { key: string; fileName: string } | null {
  if (!url.startsWith('idb://')) return null;
  const rest = url.slice('idb://'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx === -1) {
    return { key: rest, fileName: 'app.apk' };
  }
  const key = rest.slice(0, slashIdx);
  const encodedName = rest.slice(slashIdx + 1);
  let fileName = 'app.apk';
  try {
    fileName = decodeURIComponent(encodedName) || 'app.apk';
  } catch {
    fileName = 'app.apk';
  }
  return { key, fileName };
}

export async function getLocalApkFile(
  idbUrl: string
): Promise<{ blob: Blob; fileName: string } | null> {
  const parsed = parseIdbUrl(idbUrl);
  if (!parsed) return null;

  const db = await openDb();
  const record = await new Promise<StoredFileRecord | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(parsed.key);
      req.onsuccess = () =>
        resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error);
    }
  );

  if (!record?.blob) return null;
  return {
    blob: record.blob,
    fileName: record.fileName || parsed.fileName,
  };
}

export async function deleteLocalApkFile(idbUrl: string): Promise<void> {
  const parsed = parseIdbUrl(idbUrl);
  if (!parsed) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(parsed.key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup errors
  }
}
