import { Platform } from 'react-native';

const STORE_FILENAME = 'vantaged_mobile_store_v1.json';

let memoryStore: Record<string, string> = {};
let loadedFromDisk = false;

function getNativeStoreFile(): {
  exists: boolean;
  text: () => Promise<string>;
  write: (content: string) => void;
} | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system');
    if (fs?.File && fs?.Paths?.document) {
      return new fs.File(fs.Paths.document, STORE_FILENAME);
    }
  } catch {
    // Fallback to in-memory store
  }
  return null;
}

async function ensureLoaded(): Promise<void> {
  if (loadedFromDisk) return;
  loadedFromDisk = true;

  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = getNativeStoreFile();
    if (file && file.exists) {
      const raw = await file.text();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          memoryStore = { ...parsed };
        }
      }
    }
  } catch {
    // Ignore corrupt disk cache
  }
}

async function flushToDisk(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const file = getNativeStoreFile();
    if (file) {
      file.write(JSON.stringify(memoryStore));
    }
  } catch {
    // Ignore write errors
  }
}

export async function getStoredItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStore[key] ?? null;
    }
  }
  await ensureLoaded();
  return memoryStore[key] ?? null;
}

export async function setStoredItem(key: string, value: string): Promise<void> {
  memoryStore[key] = value;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore quota error
    }
    return;
  }
  await ensureLoaded();
  memoryStore[key] = value;
  await flushToDisk();
}

export async function removeStoredItem(key: string): Promise<void> {
  delete memoryStore[key];
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    return;
  }
  await ensureLoaded();
  delete memoryStore[key];
  await flushToDisk();
}

export async function getStoredJSON<T>(key: string, fallback: T): Promise<T> {
  const raw = await getStoredItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function setStoredJSON<T>(key: string, value: T): Promise<void> {
  await setStoredItem(key, JSON.stringify(value));
}
