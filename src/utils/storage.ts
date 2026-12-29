import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  DEFAULT_ADMIN_PASSWORD,
  MAX_VIDEO_DURATION_SEC,
  SAMPLE_PRODUCTS,
  WHATSAPP_DISPLAY,
  cacheSplashDurations,
  parseSplashDurations,
} from '../constants';
import type {
  AdminConfig,
  BannerHotspot,
  BannerMediaType,
  BannerVideoItem,
  MenuGroup,
  MenuProduct,
  ProductOption,
  PromoCode,
} from '../types';
import {
  hashPassword,
  supabase,
  tryRemoveFromSupabaseStorage,
  uploadToSupabaseStorage,
} from './supabase';

export const REALTIME_SYNC_CHANNEL = 'cigkofteci-live-sync';
export const REALTIME_SYNC_EVENT = 'state-changed';

export interface PersistedAdminState {
  config: AdminConfig;
  products: MenuProduct[];
  menuGroups: MenuGroup[];
  promoCodes: PromoCode[];
  videos: BannerVideoItem[];
  syncError: string | null;
}

const DEFAULT_CONFIG: AdminConfig = {
  passwordHash: 'REPLACE_WITH_BCRYPT_HASH',
  profileAvatar: null,
  panelSoundEnabled: true,
  whatsappDisplay: WHATSAPP_DISPLAY,
  splashDurations: [],
};

interface DbAdminConfigRow {
  id: number;
  password_hash: string;
  profile_avatar_url: string | null;
  panel_sound_enabled: boolean;
  whatsapp_display: string;
  splash_durations?: unknown;
  updated_at?: string;
}

interface DbProductRow {
  id: string;
  name: string;
  price: number | string;
  ingredients: string;
  discount_percent: number;
  options?: unknown;
  created_at: string;
}

interface DbMenuGroupRow {
  id: string;
  name: string;
  product_ids?: unknown;
  sort_order?: number;
  created_at: string;
}

interface DbProductImageRow {
  id: number;
  product_id: string;
  image_url: string;
  sort_order: number;
}

interface DbPromoRow {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number | string;
  min_order: number | string | null;
  max_order: number | string | null;
  created_at: string;
}

interface DbVideoRow {
  id: string;
  name: string;
  media_type?: BannerMediaType | null;
  duration_sec: number | string;
  max_loops?: number | null;
  expires_at?: string | null;
  hotspots?: unknown;
  mime_type: string;
  video_url: string;
  created_at: string;
}

function parseHotspots(raw: unknown): BannerHotspot[] {
  if (!raw) return [];
  const parsed = typeof raw === 'string' ? (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  })() : raw;
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => {
      const actionType = item.actionType === 'whatsapp' ? 'whatsapp' : 'url';
      const x = Math.min(100, Math.max(0, Number(item.x) || 0));
      const y = Math.min(100, Math.max(0, Number(item.y) || 0));
      const width = Math.min(100 - x, Math.max(1, Number(item.width) || 10));
      const height = Math.min(100 - y, Math.max(1, Number(item.height) || 10));
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `hs-${Math.random().toString(36).slice(2, 8)}`,
        x,
        y,
        width,
        height,
        actionType,
        value: typeof item.value === 'string' ? item.value : '',
        label: typeof item.label === 'string' ? item.label : undefined,
      } satisfies BannerHotspot;
    })
    .filter((h) => h.value.trim().length > 0);
}

function parseProductOptions(raw: unknown): ProductOption[] {
  if (!raw) return [];
  const parsed =
    typeof raw === 'string'
      ? (() => {
          try {
            return JSON.parse(raw);
          } catch {
            return [];
          }
        })()
      : raw;
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => {
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const rawPrice = Number(item.price);
      const price = Number.isFinite(rawPrice) && rawPrice >= 0 ? Number(rawPrice.toFixed(2)) : 0;
      return {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `opt-${Math.random().toString(36).slice(2, 8)}`,
        name,
        price,
      } satisfies ProductOption;
    })
    .filter((opt) => opt.name.length > 0);
}

function parseStringArray(raw: unknown): string[] {
  if (!raw) return [];
  const parsed =
    typeof raw === 'string'
      ? (() => {
          try {
            return JSON.parse(raw);
          } catch {
            return [];
          }
        })()
      : raw;
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export async function loadAdminState(): Promise<PersistedAdminState> {
  try {
    const [configRes, productsRes, imagesRes, promosRes, videosRes, groupsRes] = await Promise.all([
      supabase.from('admin_config').select('*').eq('id', 1).maybeSingle(),
      supabase.from('products').select('*').order('created_at', { ascending: true }),
      supabase.from('product_images').select('*').order('sort_order', { ascending: true }),
      supabase.from('promo_codes').select('*').order('created_at', { ascending: false }),
      supabase.from('banner_videos').select('*').order('created_at', { ascending: true }),
      supabase.from('menu_groups').select('*').order('sort_order', { ascending: true }),
    ]);

    const firstError =
      configRes.error || productsRes.error || imagesRes.error || promosRes.error || videosRes.error;

    if (firstError) {
      console.error('Supabase load error:', firstError);
      return {
        config: DEFAULT_CONFIG,
        products: SAMPLE_PRODUCTS,
        menuGroups: [],
        promoCodes: [],
        videos: [],
        syncError: firstError.message,
      };
    }

    const savedConfig = configRes.data as DbAdminConfigRow | null;
    let config: AdminConfig = DEFAULT_CONFIG;

    if (savedConfig) {
      const parsedSplash = parseSplashDurations(savedConfig.splash_durations);
      config = {
        passwordHash: savedConfig.password_hash || 'REPLACE_WITH_BCRYPT_HASH',
        profileAvatar: savedConfig.profile_avatar_url ?? null,
        panelSoundEnabled:
          typeof savedConfig.panel_sound_enabled === 'boolean'
            ? savedConfig.panel_sound_enabled
            : true,
        whatsappDisplay: savedConfig.whatsapp_display?.trim() || WHATSAPP_DISPLAY,
        splashDurations: parsedSplash,
      };
      cacheSplashDurations(parsedSplash);
    } else {
      // Seed default admin config row if table is empty
      const initialHash = await hashPassword(DEFAULT_ADMIN_PASSWORD);
      config = {
        ...DEFAULT_CONFIG,
        passwordHash: initialHash,
      };
      await saveAdminConfig(config).catch(() => {});
    }

    const imageRows = (imagesRes.data || []) as DbProductImageRow[];
    const imagesByProduct = new Map<string, string[]>();
    for (const row of imageRows) {
      const list = imagesByProduct.get(row.product_id) || [];
      list.push(row.image_url);
      imagesByProduct.set(row.product_id, list);
    }

    const productRows = (productsRes.data || []) as DbProductRow[];
    const products: MenuProduct[] = productRows.map((row) => ({
      id: row.id,
      name: row.name,
      price: Number(row.price),
      ingredients: row.ingredients || '',
      discountPercent: Number(row.discount_percent || 0),
      images: (imagesByProduct.get(row.id) || []).slice(0, 5),
      options: parseProductOptions(row.options),
      createdAt: new Date(row.created_at).getTime(),
    }));

    // Gracefully skip if menu_groups table hasn't been created in Supabase yet
    const menuGroups: MenuGroup[] = groupsRes.error
      ? []
      : ((groupsRes.data || []) as DbMenuGroupRow[]).map((row, idx) => ({
          id: row.id,
          name: row.name,
          productIds: parseStringArray(row.product_ids),
          sortOrder: typeof row.sort_order === 'number' ? row.sort_order : idx,
          createdAt: new Date(row.created_at).getTime(),
        }));

    const promoRows = (promosRes.data || []) as DbPromoRow[];
    const promoCodes: PromoCode[] = promoRows.map((row) => ({
      id: row.id,
      code: row.code,
      type: row.type,
      value: Number(row.value),
      minOrder: row.min_order !== null && row.min_order !== undefined ? Number(row.min_order) : null,
      maxOrder: row.max_order !== null && row.max_order !== undefined ? Number(row.max_order) : null,
      createdAt: new Date(row.created_at).getTime(),
    }));

    const videoRows = (videosRes.data || []) as DbVideoRow[];
    const videos: BannerVideoItem[] = videoRows.map((row) => {
      const inferredType: BannerMediaType =
        row.media_type === 'image' || row.media_type === 'video'
          ? row.media_type
          : row.mime_type?.startsWith('image/')
            ? 'image'
            : 'video';
      return {
        id: row.id,
        name: row.name,
        mediaType: inferredType,
        duration: Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, Number(row.duration_sec) || 5)),
        maxLoops:
          row.max_loops !== null && row.max_loops !== undefined && Number(row.max_loops) > 0
            ? Math.floor(Number(row.max_loops))
            : null,
        expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
        hotspots: parseHotspots(row.hotspots),
        mimeType: row.mime_type,
        url: row.video_url,
        createdAt: new Date(row.created_at).getTime(),
      };
    });

    return {
      config,
      products,
      menuGroups,
      promoCodes,
      videos,
      syncError: null,
    };
  } catch (err) {
    console.error('Supabase load exception:', err);
    return {
      config: DEFAULT_CONFIG,
      products: SAMPLE_PRODUCTS,
      menuGroups: [],
      promoCodes: [],
      videos: [],
      syncError: err instanceof Error ? err.message : 'Supabase bağlantısında xəta baş verdi.',
    };
  }
}

export async function saveAdminConfig(
  config: AdminConfig,
  options?: { requireSplashColumn?: boolean }
): Promise<void> {
  const cleanSplash = parseSplashDurations(config.splashDurations);
  cacheSplashDurations(cleanSplash);

  const basePayload = {
    id: 1,
    password_hash: config.passwordHash,
    profile_avatar_url: config.profileAvatar,
    panel_sound_enabled: config.panelSoundEnabled,
    whatsapp_display: config.whatsappDisplay,
    updated_at: new Date().toISOString(),
  };

  let { error } = await supabase
    .from('admin_config')
    .upsert({ ...basePayload, splash_durations: cleanSplash }, { onConflict: 'id' });

  if (error && error.message.toLowerCase().includes('splash_durations')) {
    if (options?.requireSplashColumn) {
      throw new Error(
        "Açılış vaxtını bazaya yazmaq üçün Supabase SQL Editor-da bu kodu işlədin: ALTER TABLE admin_config ADD COLUMN IF NOT EXISTS splash_durations JSONB NOT NULL DEFAULT '[]'::jsonb;"
      );
    }
    const retry = await supabase.from('admin_config').upsert(basePayload, { onConflict: 'id' });
    error = retry.error;
  }

  if (error) {
    throw new Error(`Tənzimləmələri yadda saxlamaq olmadı: ${error.message}`);
  }
  await broadcastSync('admin_config');
}

let activeSyncChannel: RealtimeChannel | null = null;

export function setActiveSyncChannel(channel: RealtimeChannel | null): void {
  activeSyncChannel = channel;
}

export async function broadcastSync(table: string): Promise<void> {
  const payload = {
    type: 'broadcast' as const,
    event: REALTIME_SYNC_EVENT,
    payload: { table, ts: Date.now() },
  };
  try {
    if (activeSyncChannel) {
      await activeSyncChannel.send(payload);
      return;
    }
    const channel = supabase.channel(REALTIME_SYNC_CHANNEL);
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 600);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.send(payload).finally(() => {
            window.clearTimeout(timeout);
            supabase.removeChannel(channel);
            resolve();
          });
        }
      });
    });
  } catch {
    // Non-blocking best-effort broadcast; postgres_changes & focus sync still run
  }
}

export async function putProduct(product: MenuProduct): Promise<void> {
  const cleanOptions = parseProductOptions(product.options);
  const baseRow = {
    id: product.id,
    name: product.name,
    price: product.price,
    ingredients: product.ingredients,
    discount_percent: product.discountPercent,
    created_at: new Date(product.createdAt).toISOString(),
  };

  let { error: prodError } = await supabase
    .from('products')
    .upsert({ ...baseRow, options: cleanOptions }, { onConflict: 'id' });

  if (prodError && prodError.message.toLowerCase().includes('options')) {
    if (cleanOptions.length === 0) {
      const retry = await supabase.from('products').upsert(baseRow, { onConflict: 'id' });
      prodError = retry.error;
    } else {
      throw new Error(
        "Məhsul seçimlərini yadda saxlamaq üçün Supabase SQL Editor-da bu kodu işlədin: ALTER TABLE products ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '[]'::jsonb;"
      );
    }
  }

  if (prodError) {
    throw new Error(`Məhsulu yadda saxlamaq olmadı: ${prodError.message}`);
  }

  // Replace images for this product in exact sort order (0..4)
  const { error: delImgError } = await supabase
    .from('product_images')
    .delete()
    .eq('product_id', product.id);

  if (delImgError) {
    throw new Error(`Köhnə şəkilləri yeniləmək olmadı: ${delImgError.message}`);
  }

  const trimmedImages = product.images.slice(0, 5);
  if (trimmedImages.length > 0) {
    const rows = trimmedImages.map((url, idx) => ({
      product_id: product.id,
      image_url: url,
      sort_order: idx,
    }));
    const { error: insertImgError } = await supabase.from('product_images').insert(rows);
    if (insertImgError) {
      throw new Error(`Şəkilləri yadda saxlamaq olmadı: ${insertImgError.message}`);
    }
  }
  await broadcastSync('products');
}

export async function deleteProductById(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) {
    throw new Error(`Məhsulu silmək olmadı: ${error.message}`);
  }
  await broadcastSync('products');
}

export async function putMenuGroup(group: MenuGroup): Promise<void> {
  const { error } = await supabase.from('menu_groups').upsert(
    {
      id: group.id,
      name: group.name,
      product_ids: group.productIds,
      sort_order: group.sortOrder,
      created_at: new Date(group.createdAt).toISOString(),
    },
    { onConflict: 'id' }
  );

  if (error) {
    const missingTable =
      error.message.toLowerCase().includes('menu_groups') &&
      (error.message.toLowerCase().includes('does not exist') ||
        error.message.toLowerCase().includes('schema cache'));
    throw new Error(
      missingTable
        ? 'Qrupları yadda saxlamaq üçün Supabase SQL Editor-da menu_groups cədvəlini yaradan SQL kodunu işlədin.'
        : `Qrupu yadda saxlamaq olmadı: ${error.message}`
    );
  }
  await broadcastSync('menu_groups');
}

export async function deleteMenuGroupById(id: string): Promise<void> {
  const { error } = await supabase.from('menu_groups').delete().eq('id', id);
  if (error) {
    throw new Error(`Qrupu silmək olmadı: ${error.message}`);
  }
  await broadcastSync('menu_groups');
}

export async function reorderMenuGroups(orderedGroups: MenuGroup[]): Promise<void> {
  const rows = orderedGroups.map((group, idx) => ({
    id: group.id,
    name: group.name,
    product_ids: group.productIds,
    sort_order: idx,
    created_at: new Date(group.createdAt).toISOString(),
  }));
  const { error } = await supabase.from('menu_groups').upsert(rows, { onConflict: 'id' });
  if (error) {
    throw new Error(`Qrupların sırasını yadda saxlamaq olmadı: ${error.message}`);
  }
  await broadcastSync('menu_groups');
}

export async function putPromoCode(promo: PromoCode): Promise<void> {
  const { error } = await supabase.from('promo_codes').upsert(
    {
      id: promo.id,
      code: promo.code,
      type: promo.type,
      value: promo.value,
      min_order: promo.minOrder,
      max_order: promo.maxOrder,
      created_at: new Date(promo.createdAt).toISOString(),
    },
    { onConflict: 'id' }
  );

  if (error) {
    throw new Error(`Promo kodu yadda saxlamaq olmadı: ${error.message}`);
  }
  await broadcastSync('promo_codes');
}

export async function deletePromoCodeById(id: string): Promise<void> {
  const { error } = await supabase.from('promo_codes').delete().eq('id', id);
  if (error) {
    throw new Error(`Promo kodu silmək olmadı: ${error.message}`);
  }
  await broadcastSync('promo_codes');
}

export interface BannerUploadInput {
  file: File;
  mediaType: BannerMediaType;
  duration: number;
  maxLoops: number | null;
  expiresAt: number | null;
  hotspots?: BannerHotspot[];
}

export async function uploadBannerMediaToSupabase({
  file,
  mediaType,
  duration,
  maxLoops,
  expiresAt,
  hotspots = [],
}: BannerUploadInput): Promise<BannerVideoItem> {
  const folder = mediaType === 'image' ? 'products' : 'videos';
  let publicUrl = '';
  try {
    publicUrl = await uploadToSupabaseStorage(file, folder);
  } catch (err) {
    if (mediaType === 'image') {
      // Graceful fallback for images if Storage bucket isn't ready
      publicUrl = await fileToDataUrl(file);
    } else {
      const msg = err instanceof Error ? err.message : '';
      throw new Error(
        `Videonu Supabase Storage-a yükləmək olmadı. Supabase-də "media" adlı public bucket yaradın (${msg}).`
      );
    }
  }

  const clampedDuration = Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, Number(duration.toFixed(1))));
  const cleanLoops = maxLoops !== null && maxLoops > 0 ? Math.floor(maxLoops) : null;
  const cleanHotspots = parseHotspots(hotspots);

  const item: BannerVideoItem = {
    id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    mediaType,
    duration: clampedDuration,
    maxLoops: cleanLoops,
    expiresAt,
    hotspots: cleanHotspots,
    mimeType: file.type || (mediaType === 'image' ? 'image/jpeg' : 'video/mp4'),
    url: publicUrl,
    createdAt: Date.now(),
  };

  const basePayload = {
    id: item.id,
    name: item.name,
    media_type: item.mediaType,
    duration_sec: item.duration,
    max_loops: item.maxLoops,
    expires_at: item.expiresAt ? new Date(item.expiresAt).toISOString() : null,
    mime_type: item.mimeType,
    video_url: item.url,
    created_at: new Date(item.createdAt).toISOString(),
  };

  const { error } = await supabase.from('banner_videos').insert({
    ...basePayload,
    hotspots: cleanHotspots,
  });

  if (error) {
    // If no hotspots were defined and column isn't added yet, fall back cleanly so upload still works
    if (cleanHotspots.length === 0 && error.message.toLowerCase().includes('hotspots')) {
      const { error: retryError } = await supabase.from('banner_videos').insert(basePayload);
      if (!retryError) {
        await broadcastSync('banner_videos');
        return item;
      }
    }
    await tryRemoveFromSupabaseStorage(publicUrl).catch(() => {});
    throw new Error(
      error.message.toLowerCase().includes('hotspots')
        ? 'Düymələri yadda saxlamaq üçün Supabase SQL Editor-da bu kodu işlədin: ALTER TABLE banner_videos ADD COLUMN IF NOT EXISTS hotspots JSONB NOT NULL DEFAULT \'[]\'::jsonb;'
        : `Banner məlumatını bazaya yazmaq olmadı (${error.message}). Zəhmət olmasa Supabase-də banner_videos yeniləmə SQL-ni işə salın.`
    );
  }

  await broadcastSync('banner_videos');
  return item;
}

export async function updateBannerMediaSettings(
  id: string,
  updates: {
    duration: number;
    maxLoops: number | null;
    expiresAt: number | null;
    hotspots?: BannerHotspot[];
  }
): Promise<void> {
  const clampedDuration = Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, Number(updates.duration.toFixed(1))));
  const cleanLoops =
    updates.maxLoops !== null && updates.maxLoops > 0 ? Math.floor(updates.maxLoops) : null;

  const payload: Record<string, unknown> = {
    duration_sec: clampedDuration,
    max_loops: cleanLoops,
    expires_at: updates.expiresAt ? new Date(updates.expiresAt).toISOString() : null,
  };
  if (updates.hotspots !== undefined) {
    payload.hotspots = parseHotspots(updates.hotspots);
  }

  const { error } = await supabase.from('banner_videos').update(payload).eq('id', id);

  if (error) {
    throw new Error(
      error.message.toLowerCase().includes('hotspots')
        ? 'Düymələri yadda saxlamaq üçün Supabase SQL Editor-da bu kodu işlədin: ALTER TABLE banner_videos ADD COLUMN IF NOT EXISTS hotspots JSONB NOT NULL DEFAULT \'[]\'::jsonb;'
        : `Banner parametrlərini yeniləmək olmadı (${error.message}). Supabase SQL yeniləməsini yoxlayın.`
    );
  }

  await broadcastSync('banner_videos');
}

export async function updateBannerHotspots(id: string, hotspots: BannerHotspot[]): Promise<void> {
  const cleanHotspots = parseHotspots(hotspots);
  const { error } = await supabase
    .from('banner_videos')
    .update({ hotspots: cleanHotspots })
    .eq('id', id);

  if (error) {
    throw new Error(
      error.message.toLowerCase().includes('hotspots')
        ? 'Düymələri yadda saxlamaq üçün Supabase SQL Editor-da bu kodu işlədin: ALTER TABLE banner_videos ADD COLUMN IF NOT EXISTS hotspots JSONB NOT NULL DEFAULT \'[]\'::jsonb;'
        : `Düymələri yeniləmək olmadı: ${error.message}`
    );
  }

  await broadcastSync('banner_videos');
}

export async function deleteBannerVideoFromSupabase(video: BannerVideoItem): Promise<void> {
  const { error } = await supabase.from('banner_videos').delete().eq('id', video.id);
  if (error) {
    throw new Error(`Faylı silmək olmadı: ${error.message}`);
  }
  await tryRemoveFromSupabaseStorage(video.url).catch(() => {});
  await broadcastSync('banner_videos');
}

export async function uploadImageWithFallback(
  file: File,
  folder: 'products' | 'avatars'
): Promise<string> {
  try {
    return await uploadToSupabaseStorage(file, folder);
  } catch {
    // Graceful fallback to data URL if Storage bucket 'media' isn't set up yet
    return fileToDataUrl(file);
  }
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
