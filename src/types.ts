export interface ProductOption {
  id: string;
  name: string;
  price: number; // extra price added on top of product price (0 = free)
}

export interface MenuProduct {
  id: string;
  name: string;
  price: number;
  ingredients: string;
  discountPercent: number; // 0 to 100
  images: string[]; // 0 to 5 images (asset URL or data URL)
  options?: ProductOption[];
  createdAt: number;
}

export interface MenuGroup {
  id: string;
  name: string;
  productIds: string[];
  sortOrder: number;
  createdAt: number;
}

export type PromoDiscountType = 'percent' | 'fixed';

export interface PromoCode {
  id: string;
  code: string; // Strictly case-sensitive
  type: PromoDiscountType;
  value: number; // % (0-100) or AZN
  minOrder: number | null; // null = no limit
  maxOrder: number | null; // null = no limit
  createdAt: number;
}

export interface StoredBannerVideo {
  id: string;
  name: string;
  duration: number; // seconds, <= 20
  mimeType: string;
  blob: Blob;
  createdAt: number;
}

export type BannerMediaType = 'video' | 'image';

export type BannerHotspotActionType = 'url' | 'whatsapp';

export interface BannerHotspot {
  id: string;
  x: number; // percentage 0..100 from left of rendered media
  y: number; // percentage 0..100 from top of rendered media
  width: number; // percentage 0..100
  height: number; // percentage 0..100
  actionType: BannerHotspotActionType;
  value: string; // URL or WhatsApp phone number
  label?: string;
}

export interface BannerVideoItem {
  id: string;
  name: string;
  mediaType: BannerMediaType;
  duration: number; // seconds, 1..20
  maxLoops: number | null; // null = unlimited
  expiresAt: number | null; // unix ms, null = never expires
  hotspots: BannerHotspot[];
  url: string;
  mimeType?: string;
  createdAt: number;
}

export interface CartItem {
  key: string; // productId or productId::sortedOptionIds
  productId: string;
  quantity: number;
  selectedOptions: ProductOption[];
}

export interface AdminConfig {
  passwordHash: string;
  profileAvatar: string | null;
  panelSoundEnabled: boolean;
  whatsappDisplay: string;
  splashDurations: number[]; // 0..4 random opening splash durations in seconds (empty = 2s default)
}

export interface FlyingItem {
  id: string;
  image: string | null;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface PromoEvaluation {
  valid: boolean;
  discountAmount: number;
  eligibleBase: number;
  cappedByMax: boolean;
  message: string;
}

export type AdminTab = 'products' | 'groups' | 'videos' | 'promos' | 'profile';
