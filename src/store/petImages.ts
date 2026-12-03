// Shared avatar/image storage. Keep the database/key contract and legacy Blobs.
const DB_NAME = 'lunartide-pet-images';
const STORE_NAME = 'images';

interface BinaryImageRecord {
  version: 1;
  data: ArrayBuffer;
  fileType: string;
}

export function decodePetImageRecord(record: unknown): Blob | null {
  if (record instanceof Blob) return record;
  if (!record || typeof record !== 'object') return null;
  const value = record as Partial<BinaryImageRecord>;
  if (value.version !== 1 || !(value.data instanceof ArrayBuffer) || !value.data.byteLength
    || typeof value.fileType !== 'string' || !value.fileType.startsWith('image/')) return null;
  return new Blob([value.data], { type: value.fileType });
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePetImage(key: string, blob: Blob): Promise<void> {
  // Encode before opening the transaction; awaiting inside it can auto-commit.
  const record: BinaryImageRecord = { version: 1, data: await blob.arrayBuffer(), fileType: blob.type };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    let requestError: DOMException | null = null;
    try {
      const request = tx.objectStore(STORE_NAME).put(record, key);
      request.onerror = () => { requestError = request.error; };
    } catch (error) { db.close(); reject(error); return; }
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error || requestError || new Error('Image storage transaction aborted')); };
  });
}

export async function getPetImage(key: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => { db.close(); resolve(decodePetImageRecord(req.result)); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export async function deletePetImage(key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function deletePetImages(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    keys.forEach((key) => store.delete(key));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
