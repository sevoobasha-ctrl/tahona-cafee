import { APP_VERSION } from '../core/rbacEngine';
import type {
  DeviceType,
  ManagerAccount,
  QueuedSyncOperation,
} from '../core/rbacTypes';
import type { AppState } from '../core/types';
import { validateAndHydrateState } from './storageAdapter';

const DB_NAME = 'cafe_inventory_offline_db';
const DB_VERSION = 1;
const LEGACY_LOCAL_STORAGE_KEY = 'cafe_inventory_system_state_v1';

const STORES = {
  appState: 'app_state',
  syncQueue: 'sync_queue',
  deviceMeta: 'device_meta',
  cachedAccount: 'cached_account',
} as const;

export interface LocalDeviceMeta {
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  appVersion: string;
  lastOnlineAt?: string;
  lastSyncAt?: string;
  createdAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.appState)) {
          db.createObjectStore(STORES.appState);
        }
        if (!db.objectStoreNames.contains(STORES.syncQueue)) {
          db.createObjectStore(STORES.syncQueue, { keyPath: 'opId' });
        }
        if (!db.objectStoreNames.contains(STORES.deviceMeta)) {
          db.createObjectStore(STORES.deviceMeta);
        }
        if (!db.objectStoreNames.contains(STORES.cachedAccount)) {
          db.createObjectStore(STORES.cachedAccount);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9\-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.slice(0, 96);
}

function detectDeviceType(): DeviceType {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/ipad|tablet|(android(?!.*mobile))/.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/.test(ua)) return 'mobile';
  return 'desktop';
}

function detectDeviceName(type: DeviceType): string {
  if (typeof navigator === 'undefined') return 'جهاز كافية';
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X/.test(ua)
            ? 'Mac'
            : 'جهاز';
  const typeLabel = type === 'mobile' ? 'موبايل' : type === 'tablet' ? 'تابلت' : 'كمبيوتر';
  return `${typeLabel} ${os}`;
}

export async function loadAppStateFromOfflineDb(): Promise<{ state: AppState; migrated: boolean } | null> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.appState, 'readonly');
    const stored = await reqPromise<AppState | undefined>(tx.objectStore(STORES.appState).get('current'));
    if (stored && typeof stored === 'object') {
      return { state: validateAndHydrateState(stored), migrated: false };
    }

    // One-time seamless migration from legacy localStorage without deleting it
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppState>;
        const hydrated = validateAndHydrateState(parsed);
        await saveAppStateToOfflineDb(hydrated);
        return { state: hydrated, migrated: true };
      }
    }
    return null;
  } catch (err) {
    console.warn('IndexedDB load fallback to localStorage:', err);
    return null;
  }
}

export async function saveAppStateToOfflineDb(state: AppState): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.appState, 'readwrite');
    tx.objectStore(STORES.appState).put(state, 'current');
    await txDone(tx);
  } catch (err) {
    console.warn('IndexedDB save warning:', err);
  }
}

export async function getOrCreateLocalDeviceMeta(): Promise<LocalDeviceMeta> {
  const nowIso = new Date().toISOString();
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.deviceMeta, 'readonly');
    const existing = await reqPromise<LocalDeviceMeta | undefined>(
      tx.objectStore(STORES.deviceMeta).get('meta')
    );
    if (existing && existing.deviceId) {
      const updated: LocalDeviceMeta = {
        ...existing,
        appVersion: APP_VERSION,
        lastOnlineAt: navigator.onLine ? nowIso : existing.lastOnlineAt,
      };
      await saveLocalDeviceMeta(updated);
      return updated;
    }
  } catch {
    // fallback below
  }

  const deviceType = detectDeviceType();
  const created: LocalDeviceMeta = {
    deviceId: generateSafeId('dev'),
    deviceName: detectDeviceName(deviceType),
    deviceType,
    appVersion: APP_VERSION,
    lastOnlineAt: typeof navigator !== 'undefined' && navigator.onLine ? nowIso : undefined,
    createdAt: nowIso,
  };
  await saveLocalDeviceMeta(created);
  return created;
}

export async function saveLocalDeviceMeta(meta: LocalDeviceMeta): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.deviceMeta, 'readwrite');
    tx.objectStore(STORES.deviceMeta).put(meta, 'meta');
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function getCachedAccount(): Promise<ManagerAccount | null> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.cachedAccount, 'readonly');
    const acc = await reqPromise<ManagerAccount | undefined>(
      tx.objectStore(STORES.cachedAccount).get('account')
    );
    return acc ?? null;
  } catch {
    return null;
  }
}

export async function saveCachedAccount(account: ManagerAccount | null): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.cachedAccount, 'readwrite');
    if (account) {
      tx.objectStore(STORES.cachedAccount).put(account, 'account');
    } else {
      tx.objectStore(STORES.cachedAccount).delete('account');
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function listQueuedOperations(): Promise<QueuedSyncOperation[]> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.syncQueue, 'readonly');
    const all = await reqPromise<QueuedSyncOperation[]>(tx.objectStore(STORES.syncQueue).getAll());
    return (all || []).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  } catch {
    return [];
  }
}

export async function putQueuedOperation(op: QueuedSyncOperation): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.syncQueue, 'readwrite');
    tx.objectStore(STORES.syncQueue).put(op);
    await txDone(tx);
  } catch (err) {
    console.warn('Failed to enqueue offline operation:', err);
  }
}

export async function removeQueuedOperation(opId: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.syncQueue, 'readwrite');
    tx.objectStore(STORES.syncQueue).delete(opId);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function clearSyncedQueueOperations(): Promise<void> {
  const all = await listQueuedOperations();
  const synced = all.filter((o) => o.syncStatus === 'synced');
  for (const op of synced) {
    await removeQueuedOperation(op.opId);
  }
}
