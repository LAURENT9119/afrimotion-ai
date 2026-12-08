import { parseProject, serializeProject } from './serialize';
import type { Project } from './types';

/** Sauvegarde automatique locale (IndexedDB) : rien ne quitte l'ordinateur. */
const DB = 'afrimotion';
const STORE = 'autosave';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function autosave(p: Project): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ savedAt: Date.now(), data: serializeProject(p) }, 'current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadAutosave(): Promise<{ project: Project; savedAt: number } | null> {
  const db = await open();
  const rec = await new Promise<any>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get('current');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!rec?.data) return null;
  return { project: parseProject(rec.data), savedAt: rec.savedAt };
}
