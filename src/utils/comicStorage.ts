import { requestPersistentStorage } from './audioStorage';
import type { CustomComicPage } from '../types/courses';

const DB_NAME = 'amoozeshyar_comics_db';
const DB_VERSION = 1;
const STORE_NAME = 'lesson_comics';

export interface StoredComicPageItem {
  fileName: string;
  blob: Blob;
  title?: string;
  caption?: string;
  takeaway?: string;
}

export interface StoredLessonComicRecord {
  key: string; // `${courseId}::${lessonId}`
  courseId: string;
  lessonId: string;
  title?: string;
  pages: StoredComicPageItem[];
  updatedAt: number;
}

export interface LoadedCustomComic {
  title?: string;
  pages: CustomComicPage[];
  objectUrls: string[];
}

function makeLessonKey(courseId: string, lessonId: string): string {
  return `${courseId}::${lessonId}`;
}

function openComicsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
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
    req.onerror = () => reject(req.error || new Error('Failed to open comics IndexedDB'));
  });
}

export async function loadLessonComicFromDB(
  courseId: string,
  lessonId: string
): Promise<LoadedCustomComic | null> {
  try {
    const db = await openComicsDB();
    const record = await new Promise<StoredLessonComicRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(makeLessonKey(courseId, lessonId));
      req.onsuccess = () => resolve(req.result as StoredLessonComicRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (!record || !Array.isArray(record.pages) || record.pages.length === 0) {
      return null;
    }

    const objectUrls: string[] = [];
    const pages: CustomComicPage[] = record.pages.map((p, idx) => {
      const url = URL.createObjectURL(p.blob);
      objectUrls.push(url);
      return {
        image: url,
        title: p.title || `صفحه ${idx + 1}`,
        caption: p.caption,
        takeaway: p.takeaway,
      };
    });

    return {
      title: record.title,
      pages,
      objectUrls,
    };
  } catch {
    return null;
  }
}

export async function saveLessonComicToDB(
  courseId: string,
  lessonId: string,
  files: File[],
  title?: string
): Promise<void> {
  const imageFiles = files.filter(
    (f) => f.type.startsWith('image/') || /\.(webp|png|jpe?g|gif)$/i.test(f.name)
  );
  if (imageFiles.length === 0) return;

  try {
    await requestPersistentStorage();
    const db = await openComicsDB();
    const key = makeLessonKey(courseId, lessonId);

    const existing = await new Promise<StoredLessonComicRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as StoredLessonComicRecord | undefined);
      req.onerror = () => reject(req.error);
    });

    const sortedFiles = [...imageFiles].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

    const appended: StoredComicPageItem[] = sortedFiles.map((f) => ({
      fileName: f.name,
      blob: f,
      title: f.name.replace(/\.[^.]+$/, ''),
    }));

    const nextRecord: StoredLessonComicRecord = {
      key,
      courseId,
      lessonId,
      title: title || existing?.title,
      pages: [...(existing?.pages || []), ...appended],
      updatedAt: Date.now(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(nextRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful fallback if IndexedDB quota is exceeded
  }
}

export async function clearLessonComicFromDB(courseId: string, lessonId: string): Promise<void> {
  try {
    const db = await openComicsDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeLessonKey(courseId, lessonId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
