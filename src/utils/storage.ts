import { DEFAULT_ADMIN_PASSWORD, SAMPLE_PRODUCTS } from '../constants';
import type { AdminConfig, MenuProduct, PromoCode, StoredBannerVideo } from '../types';

const DB_NAME = 'cigkofteci_cengiz_efendi_db';
const DB_VERSION = 1;

const STORE_CONFIG = 'config';
const STORE_PRODUCTS = 'products';
const STORE_PROMOS = 'promos';
const STORE_VIDEOS = 'videos';

const CONFIG_KEY = 'admin_config';

export interface PersistedAdminState {
  config: AdminConfig;
  products: MenuProduct[];
  promoCodes: PromoCode[];
  videos: StoredBannerVideo[];
}

const DEFAULT_CONFIG: AdminConfig = {
  password: DEFAULT_ADMIN_PASSWORD,
  profileAvatar: null,
  panelSoundEnabled: true,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CONFIG)) {
        db.createObjectStore(STORE_CONFIG);
      }
      if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
        db.createObjectStore(STORE_PRODUCTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROMOS)) {
        db.createObjectStore(STORE_PROMOS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        db.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAdminState(): Promise<PersistedAdminState> {
  try {
    const db = await openDatabase();

    const tx = db.transaction([STORE_CONFIG, STORE_PRODUCTS, STORE_PROMOS, STORE_VIDEOS], 'readonly');
    const savedConfig = await txPromise<AdminConfig | undefined>(
      tx.objectStore(STORE_CONFIG).get(CONFIG_KEY)
    );
    const savedProducts = await txPromise<MenuProduct[]>(tx.objectStore(STORE_PRODUCTS).getAll());
    const savedPromos = await txPromise<PromoCode[]>(tx.objectStore(STORE_PROMOS).getAll());
    const savedVideos = await txPromise<StoredBannerVideo[]>(tx.objectStore(STORE_VIDEOS).getAll());

    // Seed sample products ONLY on very first run when config has never been initialized
    if (!savedConfig) {
      await saveAdminConfig(DEFAULT_CONFIG);
      await saveAllProducts(SAMPLE_PRODUCTS);
      db.close();
      return {
        config: DEFAULT_CONFIG,
        products: SAMPLE_PRODUCTS,
        promoCodes: [],
        videos: [],
      };
    }

    db.close();
    return {
      config: {
        password: savedConfig.password || DEFAULT_ADMIN_PASSWORD,
        profileAvatar: savedConfig.profileAvatar ?? null,
        panelSoundEnabled:
          typeof savedConfig.panelSoundEnabled === 'boolean'
            ? savedConfig.panelSoundEnabled
            : true,
      },
      products: [...savedProducts].sort((a, b) => a.createdAt - b.createdAt),
      promoCodes: [...savedPromos].sort((a, b) => b.createdAt - a.createdAt),
      videos: [...savedVideos].sort((a, b) => a.createdAt - b.createdAt),
    };
  } catch {
    return {
      config: DEFAULT_CONFIG,
      products: SAMPLE_PRODUCTS,
      promoCodes: [],
      videos: [],
    };
  }
}

export async function saveAdminConfig(config: AdminConfig): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CONFIG, 'readwrite');
  tx.objectStore(STORE_CONFIG).put(config, CONFIG_KEY);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveAllProducts(products: MenuProduct[]): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
  const store = tx.objectStore(STORE_PRODUCTS);
  store.clear();
  for (const product of products) {
    store.put(product);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putProduct(product: MenuProduct): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
  tx.objectStore(STORE_PRODUCTS).put(product);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteProductById(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
  tx.objectStore(STORE_PRODUCTS).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putPromoCode(promo: PromoCode): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PROMOS, 'readwrite');
  tx.objectStore(STORE_PROMOS).put(promo);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deletePromoCodeById(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PROMOS, 'readwrite');
  tx.objectStore(STORE_PROMOS).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putBannerVideo(video: StoredBannerVideo): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_VIDEOS, 'readwrite');
  tx.objectStore(STORE_VIDEOS).put(video);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteBannerVideoById(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_VIDEOS, 'readwrite');
  tx.objectStore(STORE_VIDEOS).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const tempUrl = URL.createObjectURL(file);

    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(tempUrl);
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Videonun müddətini oxumaq mümkün olmadı.'));
        return;
      }
      resolve(duration);
    };

    video.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Bu video faylı dəstəklənmir.'));
    };

    video.src = tempUrl;
  });
}
