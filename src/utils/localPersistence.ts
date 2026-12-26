import {
  DEFAULT_BRAND_CONFIG,
  HackathonBrandConfig,
  mergeWithDefaultBrandConfig,
} from "../config/hackathonConfig";

const DB_NAME = "hackathon-id-studio-db";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const LOCAL_CONFIG_KEY = "local_brand_config";
const LEGACY_LS_KEY = "hackathon_id_brand_config_v1";

export type QuotaSeverity = "ok" | "warning" | "critical" | "unavailable";

export interface StorageQuotaStatus {
  backend: "indexeddb" | "localstorage" | "memory";
  severity: QuotaSeverity;
  usageBytes: number | null;
  quotaBytes: number | null;
  percentUsed: number | null;
  configBytes: number;
  persisted: boolean | null;
  message: string;
}

export interface SavePersistenceResult {
  ok: boolean;
  quota: StorageQuotaStatus;
  error?: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open IndexedDB."));
    req.onblocked = () =>
      reject(new Error("IndexedDB open was blocked by another tab."));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () =>
        reject(req.error ?? new Error("IndexedDB read failed."));
    });
  } finally {
    db.close();
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("IndexedDB write failed."));
      tx.onabort = () =>
        reject(tx.error ?? new Error("IndexedDB write aborted."));
      tx.objectStore(STORE_NAME).put(value, key);
    });
  } finally {
    db.close();
  }
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("IndexedDB delete failed."));
      tx.objectStore(STORE_NAME).delete(key);
    });
  } finally {
    db.close();
  }
}

export function estimateUtf8Bytes(value: unknown): number {
  try {
    const str = JSON.stringify(value);
    return new Blob([str]).size;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return "Unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name ?? "";
  const msg = (err as { message?: string }).message ?? "";
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    /quota/i.test(msg)
  );
}

export async function getStorageQuotaStatus(
  config?: HackathonBrandConfig,
  writeError?: unknown,
): Promise<StorageQuotaStatus> {
  const configBytes = config ? estimateUtf8Bytes(config) : 0;

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let percentUsed: number | null = null;
  let persisted: boolean | null = null;

  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === "number" ? est.usage : null;
      quotaBytes = typeof est.quota === "number" ? est.quota : null;
      if (usageBytes !== null && quotaBytes !== null && quotaBytes > 0) {
        percentUsed = Math.min(100, (usageBytes / quotaBytes) * 100);
      }
    }
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Ignore unsupported StorageManager APIs
  }

  let backend: StorageQuotaStatus["backend"] = "indexeddb";
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    backend = "localstorage";
  }

  if (writeError) {
    if (isQuotaError(writeError)) {
      return {
        backend,
        severity: "critical",
        usageBytes,
        quotaBytes,
        percentUsed: percentUsed ?? 100,
        configBytes,
        persisted,
        message:
          "Browser storage quota exceeded! Remove or shrink uploaded logos, or save to the Cloud backend.",
      };
    }
    return {
      backend: "memory",
      severity: "unavailable",
      usageBytes,
      quotaBytes,
      percentUsed,
      configBytes,
      persisted,
      message:
        "IndexedDB is blocked in this browser session (e.g. Private/Incognito mode). Changes may reset after closing.",
    };
  }

  if (percentUsed !== null && percentUsed >= 95) {
    return {
      backend,
      severity: "critical",
      usageBytes,
      quotaBytes,
      percentUsed,
      configBytes,
      persisted,
      message: `Browser storage is nearly full (${percentUsed.toFixed(1)}% used: ${formatBytes(usageBytes)} of ${formatBytes(quotaBytes)}). Clear space or use smaller logos.`,
    };
  }

  if (percentUsed !== null && percentUsed >= 80) {
    return {
      backend,
      severity: "warning",
      usageBytes,
      quotaBytes,
      percentUsed,
      configBytes,
      persisted,
      message: `Browser storage is ${percentUsed.toFixed(1)}% full (${formatBytes(usageBytes)} / ${formatBytes(quotaBytes)}).`,
    };
  }

  if (configBytes > 3.5 * 1024 * 1024) {
    return {
      backend,
      severity: "warning",
      usageBytes,
      quotaBytes,
      percentUsed,
      configBytes,
      persisted,
      message: `Large logo bundle (${formatBytes(configBytes)}) saved locally in IndexedDB. For Cloud sync, keep total logos under 3.5 MB.`,
    };
  }

  const usageNote =
    usageBytes !== null && quotaBytes !== null
      ? ` (${formatBytes(configBytes)} config · ${formatBytes(usageBytes)} / ${formatBytes(quotaBytes)} browser quota)`
      : ` (${formatBytes(configBytes)} config)`;

  return {
    backend,
    severity: "ok",
    usageBytes,
    quotaBytes,
    percentUsed,
    configBytes,
    persisted,
    message: `Saved locally in IndexedDB across reboots${usageNote}.`,
  };
}

export async function loadLocalBrandConfig(
  storageKey = LOCAL_CONFIG_KEY,
): Promise<{ config: HackathonBrandConfig; quota: StorageQuotaStatus }> {
  try {
    const idbVal = await idbGet<Partial<HackathonBrandConfig>>(storageKey);
    if (idbVal) {
      const merged = mergeWithDefaultBrandConfig(idbVal);
      return {
        config: merged,
        quota: await getStorageQuotaStatus(merged),
      };
    }

    // Migrate legacy localStorage entry if present on default local key
    if (storageKey === LOCAL_CONFIG_KEY) {
      const legacyRaw = window.localStorage.getItem(LEGACY_LS_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as Partial<HackathonBrandConfig>;
        const merged = mergeWithDefaultBrandConfig(parsed);
        await idbSet(LOCAL_CONFIG_KEY, merged);
        return {
          config: merged,
          quota: await getStorageQuotaStatus(merged),
        };
      }
    }

    return {
      config: DEFAULT_BRAND_CONFIG,
      quota: await getStorageQuotaStatus(DEFAULT_BRAND_CONFIG),
    };
  } catch (err) {
    // Fallback to localStorage if IndexedDB fails
    try {
      const raw = window.localStorage.getItem(LEGACY_LS_KEY);
      const parsed = raw
        ? (JSON.parse(raw) as Partial<HackathonBrandConfig>)
        : {};
      const merged = mergeWithDefaultBrandConfig(parsed);
      return {
        config: merged,
        quota: await getStorageQuotaStatus(merged, err),
      };
    } catch {
      return {
        config: DEFAULT_BRAND_CONFIG,
        quota: await getStorageQuotaStatus(DEFAULT_BRAND_CONFIG, err),
      };
    }
  }
}

export async function saveLocalBrandConfig(
  config: HackathonBrandConfig,
  storageKey = LOCAL_CONFIG_KEY,
): Promise<SavePersistenceResult> {
  try {
    await idbSet(storageKey, config);
    // Keep lightweight sync mirror in localStorage when small enough (< 3 MB)
    if (storageKey === LOCAL_CONFIG_KEY) {
      try {
        const json = JSON.stringify(config);
        if (json.length < 3_000_000) {
          window.localStorage.setItem(LEGACY_LS_KEY, json);
        }
      } catch {
        // Ignore localStorage 5MB cap; IndexedDB already succeeded
      }
    }
    const quota = await getStorageQuotaStatus(config);
    return { ok: true, quota };
  } catch (err) {
    const quota = await getStorageQuotaStatus(config, err);
    return {
      ok: false,
      quota,
      error: quota.message,
    };
  }
}

export async function clearLocalBrandConfig(
  storageKey = LOCAL_CONFIG_KEY,
): Promise<StorageQuotaStatus> {
  try {
    await idbDelete(storageKey);
  } catch {
    // ignore
  }
  if (storageKey === LOCAL_CONFIG_KEY) {
    try {
      window.localStorage.removeItem(LEGACY_LS_KEY);
    } catch {
      // ignore
    }
  }
  return getStorageQuotaStatus(DEFAULT_BRAND_CONFIG);
}

/**
 * Reads an uploaded logo/image file and scales down oversized raster images (> maxDimension px)
 * while preserving transparency (PNG/WebP) so IndexedDB and Supabase payloads stay fast & lean.
 */
export function readOptimizedImageDataUrl(
  file: File,
  maxDimension = 1400,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) return reject(new Error("Empty image file."));
      // Keep crisp SVGs intact if reasonably sized
      if (file.type === "image/svg+xml" && rawUrl.length < 512_000) {
        return resolve(rawUrl);
      }
      const img = new Image();
      img.onload = () => {
        const largest = Math.max(img.width, img.height);
        if (largest <= maxDimension && rawUrl.length < 750_000) {
          return resolve(rawUrl);
        }
        const scale = Math.min(1, maxDimension / Math.max(1, largest));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(rawUrl);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        // Preserve alpha with PNG; fall back to compressed JPEG/WebP only if huge
        const pngUrl = canvas.toDataURL("image/png");
        if (pngUrl.length <= 1_400_000 || file.type === "image/png") {
          resolve(pngUrl);
        } else {
          resolve(canvas.toDataURL("image/webp", 0.9));
        }
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
