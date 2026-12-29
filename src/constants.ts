import type { BannerHotspot, CartItem, MenuProduct, ProductOption, PromoCode, PromoEvaluation } from './types';

export const BRAND_NAME = 'Çiğköfteci Cengiz Efendi';
export const WHATSAPP_DISPLAY = '060-272-00-22';
export const WHATSAPP_E164 = '994602720022';
export const DEFAULT_ADMIN_PASSWORD = 'Çiyköfte20262027';

export function normalizePhoneToE164(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return WHATSAPP_E164;
  // Convert 10-digit Azerbaijani local numbers starting with 0 (e.g. 0602720022) to 994602720022
  if (digits.startsWith('0') && digits.length === 10) {
    return `994${digits.slice(1)}`;
  }
  // Convert 9-digit Azerbaijani numbers without leading 0
  if (!digits.startsWith('994') && digits.length === 9) {
    return `994${digits}`;
  }
  return digits;
}

export const MAX_PRODUCT_IMAGES = 5;
export const MAX_VIDEO_DURATION_SEC = 20;

export const DEFAULT_SPLASH_DURATION_SEC = 2;
export const MAX_SPLASH_SLOTS = 4;
export const MIN_SPLASH_DURATION_SEC = 0.5;
export const MAX_SPLASH_DURATION_SEC = 20;
export const RARE_SPLASH_DURATION_SEC = 5;
export const RARE_SPLASH_CYCLE_SIZE = 50;

const SPLASH_CYCLE_STORAGE_KEY = 'cengiz_splash_cycle_v1';
const SPLASH_CACHE_STORAGE_KEY = 'cengiz_splash_durations_cache_v1';

export function parseSplashDurations(raw: unknown): number[] {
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
    .map((v) => Number(String(v).replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n >= MIN_SPLASH_DURATION_SEC && n <= MAX_SPLASH_DURATION_SEC)
    .slice(0, MAX_SPLASH_SLOTS)
    .map((n) => Number(n.toFixed(1)));
}

export function cacheSplashDurations(durations: number[]): void {
  try {
    window.localStorage.setItem(SPLASH_CACHE_STORAGE_KEY, JSON.stringify(parseSplashDurations(durations)));
  } catch {
    // Ignore storage errors (private browsing / quota)
  }
}

export function readCachedSplashDurations(): number[] {
  try {
    const raw = window.localStorage.getItem(SPLASH_CACHE_STORAGE_KEY);
    return raw ? parseSplashDurations(raw) : [];
  } catch {
    return [];
  }
}

export function pickRandomSplashDuration(durations: number[]): number {
  const clean = parseSplashDurations(durations);
  if (clean.length === 0) return DEFAULT_SPLASH_DURATION_SEC;
  const idx = Math.floor(Math.random() * clean.length);
  return clean[idx];
}

export function pickOpeningSplashDuration(configuredDurations: number[]): {
  durationSec: number;
  isRareFiveSec: boolean;
} {
  let isRareFiveSec = false;

  try {
    const raw = window.localStorage.getItem(SPLASH_CYCLE_STORAGE_KEY);
    let cycle: { count: number; target: number } | null = null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.count === 'number' &&
        typeof parsed.target === 'number' &&
        parsed.count >= 0 &&
        parsed.count < RARE_SPLASH_CYCLE_SIZE &&
        parsed.target >= 0 &&
        parsed.target < RARE_SPLASH_CYCLE_SIZE
      ) {
        cycle = { count: Math.floor(parsed.count), target: Math.floor(parsed.target) };
      }
    }

    if (!cycle) {
      cycle = {
        count: 0,
        target: Math.floor(Math.random() * RARE_SPLASH_CYCLE_SIZE),
      };
    }

    if (cycle.count === cycle.target) {
      isRareFiveSec = true;
    }

    const nextCount = cycle.count + 1;
    const nextCycle =
      nextCount >= RARE_SPLASH_CYCLE_SIZE
        ? { count: 0, target: Math.floor(Math.random() * RARE_SPLASH_CYCLE_SIZE) }
        : { count: nextCount, target: cycle.target };

    window.localStorage.setItem(SPLASH_CYCLE_STORAGE_KEY, JSON.stringify(nextCycle));
  } catch {
    isRareFiveSec = Math.floor(Math.random() * RARE_SPLASH_CYCLE_SIZE) === 0;
  }

  if (isRareFiveSec) {
    return { durationSec: RARE_SPLASH_DURATION_SEC, isRareFiveSec: true };
  }

  return {
    durationSec: pickRandomSplashDuration(configuredDurations),
    isRareFiveSec: false,
  };
}

export function isBannerItemExpired(expiresAt: number | null | undefined, nowMs = Date.now()): boolean {
  return expiresAt !== null && expiresAt !== undefined && nowMs >= expiresAt;
}

export function sanitizeHotspotUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildHotspotHref(hotspot: BannerHotspot): string | null {
  if (hotspot.actionType === 'whatsapp') {
    const digits = hotspot.value.replace(/\D/g, '');
    if (digits.length < 7) return null;
    return `https://wa.me/${normalizePhoneToE164(hotspot.value)}`;
  }
  return sanitizeHotspotUrl(hotspot.value);
}

export function formatTimeSec(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export const MAIN_LOGO_URL = '/src/assets/images/logo_cengiz_efendi_1798296777092.jpg';
export const CHEF_HEAD_RED_URL = '/src/assets/images/chef_head_red_1798296775275.jpg';

export const SAMPLE_PRODUCTS: MenuProduct[] = [
  {
    id: 'sample-cigkofte-durum',
    name: 'Çiğköftə Dürüm',
    price: 4.5,
    ingredients:
      'Əl ilə yoğrulmuş xüsusi çiğköftə, təzə lavaş, xırtıldayan kahı, təzə nanə, cəfəri, limon, nar əşisi, acı sous və turşu bibər.',
    discountPercent: 0,
    images: [
      '/src/assets/images/cigkofte_durum_main_1798296776203.jpg',
      '/src/assets/images/cigkofte_durum_detail_1798296777423.jpg',
    ],
    createdAt: 1700000000001,
  },
  {
    id: 'sample-cigkofte-porsiyon',
    name: 'Çiğköftə Porsiyon (Ailə Seti)',
    price: 16.0,
    ingredients:
      'Böyük boşqab əl sıxma çiğköftə, bol təzə kahı yarpaqları, 4 ədəd incə lavaş, limon dilimləri, təzə nanə, pomidor, turşu bibər və nar əşisi.',
    discountPercent: 10,
    images: [
      '/src/assets/images/cigkofte_porsiyon_main_1798296776927.jpg',
      '/src/assets/images/cigkofte_porsiyon_detail_1798296777751.jpg',
    ],
    createdAt: 1700000000002,
  },
];

export function formatAZN(amount: number): string {
  return `${Number.isFinite(amount) ? amount.toFixed(2) : '0.00'} ₼`;
}

export function getDiscountedPrice(product: MenuProduct): number {
  const discount = Math.min(100, Math.max(0, product.discountPercent || 0));
  const raw = product.price * (1 - discount / 100);
  return Math.max(0, Number(raw.toFixed(2)));
}

export function getOptionsTotal(options: ProductOption[] | undefined): number {
  if (!options || options.length === 0) return 0;
  return Number(
    options.reduce((sum, opt) => sum + Math.max(0, Number(opt.price) || 0), 0).toFixed(2)
  );
}

export function buildCartItemKey(productId: string, selectedOptions: ProductOption[]): string {
  if (!selectedOptions || selectedOptions.length === 0) return productId;
  const ids = [...selectedOptions]
    .map((o) => o.id)
    .sort()
    .join(',');
  return `${productId}::${ids}`;
}

export function evaluatePromoCode(
  promo: PromoCode | null,
  subtotalAfterProductDiscount: number
): PromoEvaluation {
  if (!promo) {
    return {
      valid: false,
      discountAmount: 0,
      eligibleBase: subtotalAfterProductDiscount,
      cappedByMax: false,
      message: '',
    };
  }

  if (subtotalAfterProductDiscount <= 0) {
    return {
      valid: false,
      discountAmount: 0,
      eligibleBase: 0,
      cappedByMax: false,
      message: 'Səbətiniz boşdur.',
    };
  }

  if (promo.minOrder !== null && subtotalAfterProductDiscount < promo.minOrder) {
    return {
      valid: false,
      discountAmount: 0,
      eligibleBase: subtotalAfterProductDiscount,
      cappedByMax: false,
      message: `Bu promo kod minimum ${formatAZN(promo.minOrder)} sifarişdə keçərlidir.`,
    };
  }

  let eligibleBase = subtotalAfterProductDiscount;
  let cappedByMax = false;

  if (promo.maxOrder !== null && subtotalAfterProductDiscount > promo.maxOrder) {
    eligibleBase = promo.maxOrder;
    cappedByMax = true;
  }

  let discountAmount = 0;
  if (promo.type === 'percent') {
    discountAmount = Number(((eligibleBase * promo.value) / 100).toFixed(2));
  } else {
    discountAmount = Number(Math.min(eligibleBase, promo.value).toFixed(2));
  }

  discountAmount = Math.max(0, Math.min(subtotalAfterProductDiscount, discountAmount));

  const message = cappedByMax
    ? `Promo kod tətbiq edildi (maksimum ${formatAZN(promo.maxOrder!)} məbləğə şamil olundu).`
    : 'Promo kod uğurla tətbiq edildi.';

  return {
    valid: true,
    discountAmount,
    eligibleBase,
    cappedByMax,
    message,
  };
}

export interface ReceiptBuildInput {
  cart: CartItem[];
  products: MenuProduct[];
  appliedPromo: PromoCode | null;
  customerName: string;
  customerPhone?: string;
  customerAddress: string;
  customerNote: string;
  whatsappDisplay?: string;
}

export function buildWhatsAppReceipt({
  cart,
  products,
  appliedPromo,
  customerName,
  customerPhone = '',
  customerAddress,
  customerNote,
  whatsappDisplay = WHATSAPP_DISPLAY,
}: ReceiptBuildInput): string {
  const lines: string[] = [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  lines.push(`*${BRAND_NAME}*`);
  lines.push('SİFARİŞ ÇEKİ');
  lines.push('-------------------------');

  let originalSubtotal = 0;
  let afterProductDiscount = 0;
  let totalCount = 0;

  for (const item of cart) {
    const product = productMap.get(item.productId);
    if (!product || item.quantity <= 0) continue;

    const optionsTotal = getOptionsTotal(item.selectedOptions);
    const unitFinal = Number((getDiscountedPrice(product) + optionsTotal).toFixed(2));
    const lineOriginal = (product.price + optionsTotal) * item.quantity;
    const lineFinal = unitFinal * item.quantity;

    originalSubtotal += lineOriginal;
    afterProductDiscount += lineFinal;
    totalCount += item.quantity;

    const discountText =
      product.discountPercent > 0 ? ` (-${product.discountPercent}%)` : '';

    lines.push(
      `${item.quantity}x ${product.name}${discountText}`
    );
    if (item.selectedOptions && item.selectedOptions.length > 0) {
      for (const opt of item.selectedOptions) {
        const optPriceLabel = opt.price > 0 ? `+${formatAZN(opt.price)}` : 'pulsuz';
        lines.push(`   ↳ ${opt.name} (${optPriceLabel})`);
      }
    }
    lines.push(
      `   ${formatAZN(unitFinal)} × ${item.quantity} = ${formatAZN(lineFinal)}`
    );
  }

  const productSavings = Number((originalSubtotal - afterProductDiscount).toFixed(2));
  const promoEval = evaluatePromoCode(appliedPromo, afterProductDiscount);
  const promoSavings = promoEval.valid ? promoEval.discountAmount : 0;
  const finalTotal = Math.max(0, Number((afterProductDiscount - promoSavings).toFixed(2)));

  lines.push('-------------------------');
  lines.push(`Məhsul sayı: ${totalCount} ədəd`);
  lines.push(`Ara cəm: ${formatAZN(originalSubtotal)}`);

  if (productSavings > 0) {
    lines.push(`Məhsul endirimi: -${formatAZN(productSavings)}`);
  }

  if (appliedPromo && promoEval.valid && promoSavings > 0) {
    const promoLabel =
      appliedPromo.type === 'percent'
        ? `${appliedPromo.value}%`
        : formatAZN(appliedPromo.value);
    lines.push(`Promo kod (${appliedPromo.code} · ${promoLabel}): -${formatAZN(promoSavings)}`);
  }

  lines.push('Çatdırılma: PULSUZ (0.00 ₼)');
  lines.push(`*YEKUN MƏBLƏĞ: ${formatAZN(finalTotal)}*`);

  if (
    customerName.trim() ||
    customerPhone.trim() ||
    customerAddress.trim() ||
    customerNote.trim()
  ) {
    lines.push('-------------------------');
    if (customerName.trim()) lines.push(`Ad: ${customerName.trim()}`);
    if (customerPhone.trim()) lines.push(`Telefon: ${customerPhone.trim()}`);
    if (customerAddress.trim()) lines.push(`Ünvan: ${customerAddress.trim()}`);
    if (customerNote.trim()) lines.push(`Qeyd: ${customerNote.trim()}`);
  }

  lines.push('-------------------------');
  lines.push(`WhatsApp: ${whatsappDisplay}`);
  return lines.join('\n');
}
