import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Film,
  ImagePlus,
  KeyRound,
  LogOut,
  MousePointerClick,
  Package,
  Pencil,
  Percent,
  Phone,
  Plus,
  Save,
  Tag,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  MAX_PRODUCT_IMAGES,
  MAX_VIDEO_DURATION_SEC,
  formatAZN,
  getDiscountedPrice,
  isBannerItemExpired,
} from '../constants';
import { playPanelSound } from '../utils/sounds';
import { uploadImageWithFallback } from '../utils/storage';
import { hashPassword, verifyPasswordAgainstStored } from '../utils/supabase';
import {
  BannerMediaEditorModal,
  type BannerMediaEditorEditPayload,
  type BannerMediaEditorSavePayload,
} from './BannerMediaEditorModal';
import type {
  AdminConfig,
  AdminTab,
  BannerHotspot,
  BannerMediaType,
  BannerVideoItem,
  MenuProduct,
  PromoCode,
  PromoDiscountType,
} from '../types';

interface AdminProfilePanelProps {
  config: AdminConfig;
  products: MenuProduct[];
  promoCodes: PromoCode[];
  videos: BannerVideoItem[];
  onExit: () => void;
  onUpdateConfig: (next: AdminConfig) => Promise<void>;
  onSaveProduct: (product: MenuProduct) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onAddBannerMedia: (input: {
    file: File;
    mediaType: BannerMediaType;
    duration: number;
    maxLoops: number | null;
    expiresAt: number | null;
    hotspots: BannerHotspot[];
  }) => Promise<void>;
  onUpdateBannerMedia: (
    id: string,
    updates: {
      duration: number;
      maxLoops: number | null;
      expiresAt: number | null;
      hotspots?: BannerHotspot[];
    }
  ) => Promise<void>;
  onUpdateBannerHotspots: (id: string, hotspots: BannerHotspot[]) => Promise<void>;
  onDeleteVideo: (id: string) => Promise<void>;
  onSavePromo: (promo: PromoCode) => Promise<void>;
  onDeletePromo: (id: string) => Promise<void>;
}

interface ProductFormState {
  id: string | null;
  name: string;
  price: string;
  ingredients: string;
  discountPercent: string;
  images: string[];
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  id: null,
  name: '',
  price: '',
  ingredients: '',
  discountPercent: '0',
  images: [],
};

export function AdminProfilePanel({
  config,
  products,
  promoCodes,
  videos,
  onExit,
  onUpdateConfig,
  onSaveProduct,
  onDeleteProduct,
  onAddBannerMedia,
  onUpdateBannerMedia,
  onUpdateBannerHotspots,
  onDeleteVideo,
  onSavePromo,
  onDeletePromo,
}: AdminProfilePanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [toast, setToast] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  // Product state
  const [productForm, setProductForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [quickDiscountDraft, setQuickDiscountDraft] = useState<Record<string, string>>({});
  const [productSaving, setProductSaving] = useState(false);
  const [productDropActive, setProductDropActive] = useState(false);
  const productImageInputRef = useRef<HTMLInputElement | null>(null);

  // Banner media (Video or Image) state
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [bannerDropActive, setBannerDropActive] = useState(false);
  const [bannerMediaDuration, setBannerMediaDuration] = useState('5');
  const [bannerMaxLoops, setBannerMaxLoops] = useState('');
  const [bannerExpiresAt, setBannerExpiresAt] = useState('');
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [editBannerDuration, setEditBannerDuration] = useState('5');
  const [editBannerLoops, setEditBannerLoops] = useState('');
  const [editBannerExpires, setEditBannerExpires] = useState('');
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: 'create' | 'edit-hotspots';
    mediaType: BannerMediaType;
    file: File | null;
    targetItem: BannerVideoItem | null;
    autoStartDrawing: boolean;
  }>({
    open: false,
    mode: 'create',
    mediaType: 'image',
    file: null,
    targetItem: null,
    autoStartDrawing: false,
  });
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // Promo state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoType, setPromoType] = useState<PromoDiscountType>('percent');
  const [promoValue, setPromoValue] = useState('');
  const [promoMin, setPromoMin] = useState('');
  const [promoMax, setPromoMax] = useState('');
  const [promoError, setPromoError] = useState('');

  // Profile / password / phone state
  const [phoneInput, setPhoneInput] = useState(config.whatsappDisplay);
  const [phoneError, setPhoneError] = useState('');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPhoneInput(config.whatsappDisplay);
  }, [config.whatsappDisplay]);

  const showToast = (text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  const sound = (kind: 'click' | 'open' | 'success' | 'error' | 'delete') => {
    playPanelSound(kind, config.panelSoundEnabled);
  };

  const handleToggleSound = async () => {
    const nextEnabled = !config.panelSoundEnabled;
    if (nextEnabled) {
      playPanelSound('click', true);
    }
    await onUpdateConfig({ ...config, panelSoundEnabled: nextEnabled });
    showToast(nextEnabled ? 'Panel səsi açıldı.' : 'Panel səsi bağlandı.');
  };

  const handleTabChange = (tab: AdminTab) => {
    sound('click');
    setActiveTab(tab);
  };

  /* ---------------- PRODUCT HANDLERS ---------------- */

  const processProductImageFiles = async (rawFiles: File[]) => {
    const files = rawFiles.filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      sound('error');
      showToast('Zəhmət olmasa yalnız şəkil faylı seçin və ya sürükləyin.', 'err');
      return;
    }

    const remaining = MAX_PRODUCT_IMAGES - productForm.images.length;
    if (remaining <= 0) {
      sound('error');
      showToast(`Bir məhsula maksimum ${MAX_PRODUCT_IMAGES} şəkil əlavə edilə bilər.`, 'err');
      return;
    }

    const chosen = files.slice(0, remaining);
    try {
      const urls = await Promise.all(
        chosen.map((file) => uploadImageWithFallback(file, 'products'))
      );
      setProductForm((prev) => ({
        ...prev,
        images: [...prev.images, ...urls].slice(0, MAX_PRODUCT_IMAGES),
      }));
      sound('click');
      if (files.length > remaining) {
        showToast(`Maksimum limitə görə ilk ${remaining} şəkil əlavə edildi.`);
      }
    } catch {
      sound('error');
      showToast('Şəkil yüklənərkən xəta baş verdi.', 'err');
    }
  };

  const handleProductImagesSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    await processProductImageFiles(files);
  };

  const handleProductDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!productDropActive) setProductDropActive(true);
  };

  const handleProductDragLeave = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setProductDropActive(false);
  };

  const handleProductDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setProductDropActive(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;
    await processProductImageFiles(files);
  };

  const handleRemoveProductImage = (index: number) => {
    sound('click');
    setProductForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };

  const handleStartEditProduct = (product: MenuProduct) => {
    sound('click');
    setProductForm({
      id: product.id,
      name: product.name,
      price: String(product.price),
      ingredients: product.ingredients,
      discountPercent: String(product.discountPercent || 0),
      images: [...product.images],
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClearProductForm = () => {
    sound('click');
    setProductForm(EMPTY_PRODUCT_FORM);
  };

  const handleProductSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = productForm.name.trim();
    const parsedPrice = Number(productForm.price.replace(',', '.'));
    const parsedDiscount = Math.min(
      100,
      Math.max(0, Number(productForm.discountPercent.replace(',', '.')) || 0)
    );

    if (!cleanName) {
      sound('error');
      showToast('Məhsulun adını daxil edin.', 'err');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      sound('error');
      showToast('Düzgün qiymət daxil edin (məs: 4.50).', 'err');
      return;
    }

    setProductSaving(true);
    try {
      const existing = productForm.id
        ? products.find((p) => p.id === productForm.id)
        : undefined;

      const payload: MenuProduct = {
        id: productForm.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        price: Number(parsedPrice.toFixed(2)),
        ingredients: productForm.ingredients.trim(),
        discountPercent: Number(parsedDiscount.toFixed(0)),
        images: productForm.images.slice(0, MAX_PRODUCT_IMAGES),
        createdAt: existing ? existing.createdAt : Date.now(),
      };

      await onSaveProduct(payload);
      sound('success');
      showToast(existing ? 'Məhsul yeniləndi.' : 'Yeni məhsul menyuya əlavə edildi.');
      setProductForm(EMPTY_PRODUCT_FORM);
    } catch (err) {
      sound('error');
      showToast(
        err instanceof Error ? err.message : 'Məhsulu yadda saxlamaq mümkün olmadı.',
        'err'
      );
    } finally {
      setProductSaving(false);
    }
  };

  const handleApplyQuickDiscount = async (product: MenuProduct) => {
    const raw = quickDiscountDraft[product.id];
    const parsed = Math.min(100, Math.max(0, Number((raw ?? String(product.discountPercent)).replace(',', '.')) || 0));
    try {
      await onSaveProduct({ ...product, discountPercent: Math.round(parsed) });
      sound('success');
      showToast(`${product.name} üçün endirim ${Math.round(parsed)}% olaraq yeniləndi.`);
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Endirimi yeniləmək olmadı.', 'err');
    }
  };

  const handleConfirmDeleteProduct = async (id: string) => {
    try {
      await onDeleteProduct(id);
      sound('delete');
      setConfirmDeleteProductId(null);
      if (productForm.id === id) setProductForm(EMPTY_PRODUCT_FORM);
      showToast('Məhsul menyudan silindi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Məhsulu silmək olmadı.', 'err');
    }
  };

  /* ---------------- BANNER MEDIA (VIDEO & IMAGE) HANDLERS ---------------- */

  const toDatetimeLocalValue = (timestampMs: number | null): string => {
    if (!timestampMs) return '';
    const d = new Date(timestampMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const formatExpiryLabel = (timestampMs: number | null): string => {
    if (!timestampMs) return 'Müddətsiz';
    try {
      return new Intl.DateTimeFormat('az-AZ', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(timestampMs));
    } catch {
      return new Date(timestampMs).toLocaleString();
    }
  };

  const processBannerFile = (file: File) => {
    setVideoError('');

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');

    if (!isVideo && !isImage) {
      sound('error');
      setVideoError('Zəhmət olmasa yalnız video və ya şəkil faylı seçin.');
      return;
    }

    // Open interactive editor for ANY duration video (trim to <= 20s + draw buttons) or image (draw buttons)
    sound('click');
    setEditorState({
      open: true,
      mode: 'create',
      mediaType: isImage ? 'image' : 'video',
      file,
      targetItem: null,
      autoStartDrawing: false,
    });
  };

  const handleBannerFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processBannerFile(file);
  };

  const handleBannerDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!bannerDropActive) setBannerDropActive(true);
  };

  const handleBannerDragLeave = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setBannerDropActive(false);
  };

  const handleBannerDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setBannerDropActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || videoUploading) return;
    processBannerFile(file);
  };

  const handleSaveNewFromEditor = async (payload: BannerMediaEditorSavePayload) => {
    setVideoUploading(true);
    try {
      await onAddBannerMedia(payload);
      sound('success');
      setBannerMaxLoops('');
      setBannerExpiresAt('');
      showToast(payload.mediaType === 'image' ? 'Şəkil bannerə əlavə edildi.' : 'Video bannerə əlavə edildi.');
    } finally {
      setVideoUploading(false);
    }
  };

  const handleOpenHotspotsEditor = (item: BannerVideoItem, startDrawing = false) => {
    sound('click');
    setEditorState({
      open: true,
      mode: 'edit-hotspots',
      mediaType: item.mediaType,
      file: null,
      targetItem: item,
      autoStartDrawing: startDrawing,
    });
  };

  const handleSaveEditFromEditor = async (payload: BannerMediaEditorEditPayload) => {
    if (!editorState.targetItem) return;
    const item = editorState.targetItem;
    const hadHotspotsChange =
      JSON.stringify(payload.hotspots) !== JSON.stringify(item.hotspots || []);
    const settingsChanged =
      payload.duration !== item.duration ||
      payload.maxLoops !== item.maxLoops ||
      payload.expiresAt !== item.expiresAt;

    if (hadHotspotsChange && !settingsChanged) {
      await onUpdateBannerHotspots(item.id, payload.hotspots);
    } else if (hadHotspotsChange) {
      await onUpdateBannerMedia(item.id, payload);
    } else {
      await onUpdateBannerMedia(item.id, {
        duration: payload.duration,
        maxLoops: payload.maxLoops,
        expiresAt: payload.expiresAt,
      });
    }
    sound('success');
    showToast('Banner və düymələr yeniləndi.');
  };

  const handleStartEditBanner = (item: BannerVideoItem) => {
    sound('click');
    setEditingBannerId(item.id);
    setEditBannerDuration(String(item.duration));
    setEditBannerLoops(item.maxLoops !== null ? String(item.maxLoops) : '');
    setEditBannerExpires(toDatetimeLocalValue(item.expiresAt));
  };

  const handleSaveBannerEdit = async (item: BannerVideoItem) => {
    const parsedDur =
      item.mediaType === 'image'
        ? Number(editBannerDuration.replace(',', '.'))
        : item.duration;
    if (
      item.mediaType === 'image' &&
      (!Number.isFinite(parsedDur) || parsedDur < 1 || parsedDur > MAX_VIDEO_DURATION_SEC)
    ) {
      sound('error');
      showToast(`Müddət 1 ilə ${MAX_VIDEO_DURATION_SEC} saniyə arasında olmalıdır.`, 'err');
      return;
    }

    const parsedLoops =
      editBannerLoops.trim() === '' ? null : Math.floor(Number(editBannerLoops));
    if (parsedLoops !== null && (!Number.isFinite(parsedLoops) || parsedLoops < 1)) {
      sound('error');
      showToast('Döngü sayı ən azı 1 olmalıdır.', 'err');
      return;
    }

    const parsedExpires =
      editBannerExpires.trim() === '' ? null : new Date(editBannerExpires).getTime();

    try {
      await onUpdateBannerMedia(item.id, {
        duration: Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, Number(parsedDur.toFixed(1)))),
        maxLoops: parsedLoops,
        expiresAt: parsedExpires,
      });
      sound('success');
      setEditingBannerId(null);
      showToast('Banner parametrləri yeniləndi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Yeniləmək olmadı.', 'err');
    }
  };

  const handleRemoveVideo = async (id: string) => {
    try {
      await onDeleteVideo(id);
      sound('delete');
      if (editingBannerId === id) setEditingBannerId(null);
      showToast('Banner elementi silindi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Silmək olmadı.', 'err');
    }
  };

  /* ---------------- PROMO HANDLERS ---------------- */

  const handleAddPromo = async (e: FormEvent) => {
    e.preventDefault();
    setPromoError('');

    const exactCode = promoCodeInput.trim();
    if (!exactCode) {
      sound('error');
      setPromoError('Promo kodunu daxil edin.');
      return;
    }
    if (promoCodes.some((p) => p.code === exactCode)) {
      sound('error');
      setPromoError('Bu promo kod artıq mövcuddur.');
      return;
    }

    const val = Number(promoValue.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) {
      sound('error');
      setPromoError('Endirim dəyərini düzgün daxil edin.');
      return;
    }
    if (promoType === 'percent' && val > 100) {
      sound('error');
      setPromoError('Faiz endirimi 100%-dən çox ola bilməz.');
      return;
    }

    const minOrder = promoMin.trim() === '' ? null : Number(promoMin.replace(',', '.'));
    const maxOrder = promoMax.trim() === '' ? null : Number(promoMax.replace(',', '.'));

    if (minOrder !== null && (!Number.isFinite(minOrder) || minOrder < 0)) {
      sound('error');
      setPromoError('Minimum məbləğ düzgün deyil.');
      return;
    }
    if (maxOrder !== null && (!Number.isFinite(maxOrder) || maxOrder <= 0)) {
      sound('error');
      setPromoError('Maksimum məbləğ düzgün deyil.');
      return;
    }
    if (minOrder !== null && maxOrder !== null && maxOrder < minOrder) {
      sound('error');
      setPromoError('Maksimum məbləğ minimum məbləğdən kiçik ola bilməz.');
      return;
    }

    const promo: PromoCode = {
      id: `promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: exactCode,
      type: promoType,
      value: Number(val.toFixed(2)),
      minOrder: minOrder !== null ? Number(minOrder.toFixed(2)) : null,
      maxOrder: maxOrder !== null ? Number(maxOrder.toFixed(2)) : null,
      createdAt: Date.now(),
    };

    try {
      await onSavePromo(promo);
      sound('success');
      setPromoCodeInput('');
      setPromoValue('');
      setPromoMin('');
      setPromoMax('');
      showToast(`"${exactCode}" promo kodu əlavə edildi.`);
    } catch (err) {
      sound('error');
      setPromoError(err instanceof Error ? err.message : 'Promo kodu yadda saxlamaq olmadı.');
    }
  };

  const handleRemovePromo = async (id: string) => {
    try {
      await onDeletePromo(id);
      sound('delete');
      showToast('Promo kod silindi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Promo kodu silmək olmadı.', 'err');
    }
  };

  /* ---------------- PROFILE / PASSWORD HANDLERS ---------------- */

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await uploadImageWithFallback(file, 'avatars');
      await onUpdateConfig({ ...config, profileAvatar: url });
      sound('success');
      showToast('Profil şəkli yeniləndi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Profil şəkli yüklənmədi.', 'err');
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      await onUpdateConfig({ ...config, profileAvatar: null });
      sound('delete');
      showToast('Profil şəkli silindi.');
    } catch (err) {
      sound('error');
      showToast(err instanceof Error ? err.message : 'Profil şəkli silinmədi.', 'err');
    }
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    const cleaned = phoneInput.trim();
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length < 9) {
      sound('error');
      setPhoneError('Düzgün telefon nömrəsi daxil edin (məs: 060-272-00-22).');
      return;
    }
    try {
      await onUpdateConfig({ ...config, whatsappDisplay: cleaned });
      sound('success');
      showToast('WhatsApp sifariş nömrəsi yeniləndi.');
    } catch (err) {
      sound('error');
      setPhoneError(err instanceof Error ? err.message : 'Nömrəni yadda saxlamaq olmadı.');
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');

    const isMatch = await verifyPasswordAgainstStored(currentPw, config.passwordHash);
    if (!isMatch) {
      sound('error');
      setPwError('Cari şifrə yanlışdır.');
      return;
    }
    if (newPw.trim().length < 4) {
      sound('error');
      setPwError('Yeni şifrə ən azı 4 simvol olmalıdır.');
      return;
    }
    if (newPw !== confirmPw) {
      sound('error');
      setPwError('Yeni şifrə və təkrarı uyğun gəlmir.');
      return;
    }

    try {
      const nextHash = await hashPassword(newPw);
      await onUpdateConfig({ ...config, passwordHash: nextHash });
      sound('success');
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      showToast('Şifrə uğurla dəyişdirildi.');
    } catch (err) {
      sound('error');
      setPwError(err instanceof Error ? err.message : 'Şifrəni yeniləmək olmadı.');
    }
  };

  const tabs: { id: AdminTab; label: string; icon: typeof Package; count?: number }[] = [
    { id: 'products', label: 'Məhsullar', icon: Package, count: products.length },
    { id: 'videos', label: 'Video və Şəkil', icon: Film, count: videos.length },
    { id: 'promos', label: 'Promo kodlar', icon: Tag, count: promoCodes.length },
    { id: 'profile', label: 'Profil və Şifrə', icon: KeyRound },
  ];

  return (
    <div className="min-h-screen bg-[#FAF8F7] text-[#1A1413]">
      {/* Profile Panel Header */}
      <header className="sticky top-0 z-40 border-b border-[#ECE4E2] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-[#C81D11] bg-[#FAF8F7]">
              {config.profileAvatar ? (
                <img
                  src={config.profileAvatar}
                  alt="Profil"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#C81D11]">
                  <User className="h-5 w-5" />
                </div>
              )}
            </div>

            <img
              src={MAIN_LOGO_URL}
              alt={BRAND_NAME}
              referrerPolicy="no-referrer"
              className="hidden h-9 w-auto rounded object-contain sm:block"
            />
            <span className="font-display text-sm font-bold text-[#1A1413] truncate sm:hidden">
              Profil
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={config.panelSoundEnabled ? 'Panel səsini bağla' : 'Panel səsini aç'}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E2D8D5] bg-white px-3 py-2 text-xs font-semibold text-[#1A1413] transition hover:bg-[#FAF8F7] whitespace-nowrap shrink-0"
            >
              {config.panelSoundEnabled ? (
                <>
                  <Volume2 className="h-4 w-4 text-[#C81D11]" />
                  <span className="hidden sm:inline">Səs açıq</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4 text-[#8A7D7A]" />
                  <span className="hidden sm:inline">Səs bağlı</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                sound('click');
                onExit();
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#C81D11] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#9E140B] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span>Çıxış</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast feedback */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[110] flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-xl animate-modal-in ${
            toast.type === 'err' ? 'bg-[#1A1413]' : 'bg-[#C81D11]'
          }`}
          role="status"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Title & Tab bar */}
        <div className="space-y-4">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#1A1413] sm:text-3xl">
              Profil
            </h1>
            <p className="mt-1 text-sm text-[#6B5F5D]">
              Buradan edilən bütün dəyişikliklər yadda saxlanılır və sayta yenidən girəndə də qalır.
            </p>
          </div>

          <div className="flex gap-1 overflow-x-auto rounded-xl border border-[#ECE4E2] bg-white p-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 sm:text-sm ${
                    isActive
                      ? 'bg-[#C81D11] text-white shadow-sm'
                      : 'text-[#6B5F5D] hover:bg-[#FAF8F7] hover:text-[#1A1413]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isActive ? 'text-white/90' : 'text-[#8A7D7A]'
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ==================== PRODUCTS TAB ==================== */}
        {activeTab === 'products' && (
          <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            {/* Add / Edit Product Form */}
            <form
              onSubmit={handleProductSubmit}
              className="space-y-4 rounded-2xl border border-[#ECE4E2] bg-white p-5 sm:p-6 self-start"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#1A1413]">
                  {productForm.id ? 'Məhsulu redaktə et' : 'Yeni məhsul əlavə et'}
                </h2>
                {productForm.id && (
                  <button
                    type="button"
                    onClick={handleClearProductForm}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B5F5D] hover:text-[#C81D11]"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Ləğv et</span>
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#6B5F5D]">Məhsulun adı</label>
                <input
                  type="text"
                  value={productForm.name}
                  onChange={(e) => setProductForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Məs: Acılı Çiğköftə Dürüm"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">Qiymət (₼)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={productForm.price}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, price: e.target.value }))
                    }
                    placeholder="4.50"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">Endirim (%)</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={productForm.discountPercent}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, discountPercent: e.target.value }))
                    }
                    placeholder="0"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#6B5F5D]">İçindəkilər</label>
                <textarea
                  rows={3}
                  value={productForm.ingredients}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, ingredients: e.target.value }))
                  }
                  placeholder="Lavaş, kahı, nanə, limon, nar əşisi..."
                  className="w-full resize-none rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                />
              </div>

              {/* 0 to 5 images upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#6B5F5D]">
                    Şəkillər (min 0, max {MAX_PRODUCT_IMAGES})
                  </label>
                  <span className="font-mono text-xs text-[#8A7D7A] tabular-nums">
                    {productForm.images.length} / {MAX_PRODUCT_IMAGES}
                  </span>
                </div>

                <input
                  ref={productImageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleProductImagesSelect}
                  className="hidden"
                />

                <div
                  onDragOver={handleProductDragOver}
                  onDragEnter={handleProductDragOver}
                  onDragLeave={handleProductDragLeave}
                  onDrop={handleProductDrop}
                  className={`grid grid-cols-3 gap-2 rounded-xl transition sm:grid-cols-5 ${
                    productDropActive ? 'bg-[#FDF2F1] p-1.5 ring-2 ring-[#C81D11]/50' : ''
                  }`}
                >
                  {productForm.images.map((src, idx) => (
                    <div
                      key={`${src.slice(0, 24)}-${idx}`}
                      className="group relative aspect-square overflow-hidden rounded-lg border border-[#E2D8D5] bg-[#FAF8F7]"
                    >
                      <img
                        src={src}
                        alt={`Şəkil ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveProductImage(idx)}
                        aria-label="Şəkli sil"
                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-[#C81D11]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  {productForm.images.length < MAX_PRODUCT_IMAGES && (
                    <button
                      type="button"
                      onClick={() => productImageInputRef.current?.click()}
                      className={`flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed transition ${
                        productDropActive
                          ? 'scale-[1.03] border-[#C81D11] bg-[#FCE5E3] text-[#9E140B] ring-2 ring-[#C81D11]/30'
                          : 'border-[#C81D11]/50 bg-[#FDF2F1] text-[#C81D11] hover:bg-[#FCE5E3]'
                      }`}
                    >
                      <ImagePlus className="h-5 w-5" />
                      <span className="text-[10px] font-bold">
                        {productDropActive ? 'Buraxın' : 'Əlavə et'}
                      </span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#8A7D7A]">
                  Şəkli klikləyib seçə və ya sürükləyib «Əlavə et» hissəsinə buraxa bilərsiniz.
                </p>
              </div>

              <button
                type="submit"
                disabled={productSaving}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#C81D11] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#9E140B] disabled:opacity-60"
              >
                {productForm.id ? (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Dəyişiklikləri yadda saxla</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>Məhsulu əlavə et</span>
                  </>
                )}
              </button>
            </form>

            {/* Product List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#1A1413]">
                  Mövcud məhsullar ({products.length})
                </h2>
              </div>

              {products.length === 0 ? (
                <div className="rounded-2xl border border-[#ECE4E2] bg-white p-10 text-center text-sm text-[#6B5F5D]">
                  Hələ heç bir məhsul yoxdur. Soldakı formadan əlavə edin.
                </div>
              ) : (
                products.map((product) => {
                  const finalPrice = getDiscountedPrice(product);
                  const draftVal =
                    quickDiscountDraft[product.id] ?? String(product.discountPercent || 0);
                  const isConfirming = confirmDeleteProductId === product.id;

                  return (
                    <div
                      key={product.id}
                      className="space-y-3 rounded-2xl border border-[#ECE4E2] bg-white p-4"
                    >
                      <div className="flex gap-3.5">
                        <img
                          src={product.images[0] || CHEF_HEAD_RED_URL}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="h-20 w-24 shrink-0 rounded-lg bg-[#FAF8F7] object-cover"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="font-display text-base font-bold text-[#1A1413] truncate">
                            {product.name}
                          </h3>
                          <p className="line-clamp-2 text-xs text-[#6B5F5D]">
                            {product.ingredients || 'İçindəkilər qeyd edilməyib'}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-xs tabular-nums">
                            <span className="font-bold text-[#C81D11]">
                              {formatAZN(finalPrice)}
                            </span>
                            {product.discountPercent > 0 && (
                              <>
                                <span className="text-[#8A7D7A] line-through">
                                  {formatAZN(product.price)}
                                </span>
                                <span className="font-semibold text-[#C81D11]">
                                  (-{product.discountPercent}%)
                                </span>
                              </>
                            )}
                            <span className="text-[#8A7D7A]">· {product.images.length} şəkil</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F4ECEA] pt-3">
                        {/* Quick percentage discount */}
                        <div className="flex items-center gap-1.5">
                          <Percent className="h-3.5 w-3.5 text-[#C81D11]" />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={draftVal}
                            onChange={(e) =>
                              setQuickDiscountDraft((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            aria-label={`${product.name} endirim faizi`}
                            className="w-16 rounded-md border border-[#E2D8D5] bg-[#FAF8F7] px-2 py-1.5 font-mono text-xs tabular-nums outline-none focus:border-[#C81D11]"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyQuickDiscount(product)}
                            className="rounded-md bg-[#FAF8F7] px-2.5 py-1.5 text-xs font-bold text-[#1A1413] border border-[#E2D8D5] hover:border-[#C81D11] hover:text-[#C81D11]"
                          >
                            Endirim et
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleStartEditProduct(product)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1413] hover:bg-[#FAF8F7]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Redaktə et</span>
                          </button>

                          {isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteProduct(product.id)}
                                className="min-h-[34px] rounded-lg bg-[#C81D11] px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Təsdiqlə
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProductId(null)}
                                className="min-h-[34px] rounded-lg border border-[#E2D8D5] px-2.5 py-1.5 text-xs font-semibold text-[#6B5F5D]"
                              >
                                Yox
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                sound('click');
                                setConfirmDeleteProductId(product.id);
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E2D8D5] px-3 py-1.5 text-xs font-semibold text-[#C81D11] hover:bg-[#FDF2F1]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Sil</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ==================== BANNER MEDIA (VIDEO & IMAGE) TAB ==================== */}
        {activeTab === 'videos' && (
          <div className="space-y-6">
            <div className="space-y-5 rounded-2xl border border-[#ECE4E2] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <h2 className="font-display text-lg font-bold text-[#1A1413]">
                    Üst banner — Video və Şəkil ({videos.length})
                  </h2>
                  <p className="text-sm text-[#6B5F5D]">
                    İstənilən uzunluqda video seçə bilərsiniz — yükləməzdən əvvəl başdan-sondan
                    kəsib max {MAX_VIDEO_DURATION_SEC} san edə, həmçinin şəkil və videonun üzərinə
                    kliklənən link / WhatsApp düymələri çəkə bilərsiniz.
                  </p>
                </div>

                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*,image/*"
                  onChange={handleBannerFileSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={videoUploading}
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#C81D11] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#9E140B] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>{videoUploading ? 'Yüklənir...' : 'Video və ya şəkil əlavə et'}</span>
                </button>
              </div>

              {/* Drag-and-drop upload zone matching the dashed add box style */}
              <button
                type="button"
                disabled={videoUploading}
                onClick={() => videoInputRef.current?.click()}
                onDragOver={handleBannerDragOver}
                onDragEnter={handleBannerDragOver}
                onDragLeave={handleBannerDragLeave}
                onDrop={handleBannerDrop}
                className={`flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-5 py-7 text-center transition disabled:opacity-50 ${
                  bannerDropActive
                    ? 'scale-[1.01] border-[#C81D11] bg-[#FCE5E3] text-[#9E140B] ring-2 ring-[#C81D11]/25'
                    : 'border-[#C81D11]/45 bg-[#FDF2F1] text-[#C81D11] hover:bg-[#FCE5E3]'
                }`}
              >
                <ImagePlus className="h-7 w-7" />
                <span className="text-sm font-bold">
                  {bannerDropActive
                    ? 'Faylı bura buraxın'
                    : 'Video və ya şəkli bura sürükləyib buraxın'}
                </span>
                <span className="text-xs font-medium text-[#6B5F5D]">
                  və ya kompüterdən/telefondan seçmək üçün toxunun
                </span>
              </button>

              {/* Upload options before selecting the file */}
              <div className="grid gap-3 border-t border-[#F4ECEA] pt-4 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Şəkil qalma müddəti (1–{MAX_VIDEO_DURATION_SEC} san)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={MAX_VIDEO_DURATION_SEC}
                    step="1"
                    value={bannerMediaDuration}
                    onChange={(e) => setBannerMediaDuration(e.target.value)}
                    placeholder="5"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                  />
                  <p className="text-[11px] text-[#8A7D7A]">
                    İstənilən uzunluqda video seçib kəsmə pəncərəsində max {MAX_VIDEO_DURATION_SEC}{' '}
                    san təyin edə bilərsiniz.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Döngü sayı (dəfə)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={bannerMaxLoops}
                    onChange={(e) => setBannerMaxLoops(e.target.value)}
                    placeholder="Boş = sınırsız"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                  />
                  <p className="text-[11px] text-[#8A7D7A]">Boş qoyulsa sınırsız döngüdə qalır.</p>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Bitmə tarixi və saatı
                  </label>
                  <input
                    type="datetime-local"
                    value={bannerExpiresAt}
                    onChange={(e) => setBannerExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-xs outline-none focus:border-[#C81D11] focus:bg-white sm:text-sm"
                  />
                  <p className="text-[11px] text-[#8A7D7A]">Boş qoyulsa müddətsiz qalır.</p>
                </div>
              </div>

              {videoError && (
                <p className="text-xs font-semibold text-[#C81D11]" role="alert">
                  {videoError}
                </p>
              )}
            </div>

            {videos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D8CAC7] bg-white p-12 text-center">
                <Film className="mx-auto mb-3 h-10 w-10 text-[#C81D11]/70" />
                <p className="font-display text-base font-bold text-[#1A1413]">
                  Hələ banner video və ya şəkil əlavə edilməyib
                </p>
                <p className="mt-1 text-sm text-[#6B5F5D]">
                  İstədiyiniz qədər video və ya şəkil əlavə edə bilərsiniz (hər biri ən çox{' '}
                  {MAX_VIDEO_DURATION_SEC} saniyə).
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {videos.map((v, idx) => {
                  const expired = isBannerItemExpired(v.expiresAt);
                  const isEditing = editingBannerId === v.id;

                  return (
                    <div
                      key={v.id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[#ECE4E2] bg-white"
                    >
                      <div
                        className="relative flex aspect-[16/9] items-center justify-center p-2"
                        style={{
                          background:
                            'linear-gradient(125deg, #9E140B 0%, #C81D11 32%, #FFFFFF 32%, #FFFFFF 68%, #C81D11 68%, #9E140B 100%)',
                        }}
                      >
                        {v.mediaType === 'image' ? (
                          <img
                            src={v.url}
                            alt={v.name}
                            referrerPolicy="no-referrer"
                            className="h-full max-w-full rounded-md bg-black/5 object-contain shadow-md"
                          />
                        ) : (
                          <video
                            src={v.url}
                            controls
                            playsInline
                            preload="metadata"
                            className="h-full max-w-full rounded-md bg-black/5 object-contain shadow-md"
                          />
                        )}
                      </div>

                      <div className="flex flex-1 flex-col gap-3 p-3.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-[#1A1413] truncate">
                              {idx + 1}. {v.name}
                            </p>
                            <span className="shrink-0 font-mono text-[11px] font-bold text-[#C81D11]">
                              {v.mediaType === 'image' ? 'Şəkil' : 'Video'}
                            </span>
                          </div>

                          <p className="text-xs text-[#6B5F5D] tabular-nums">
                            Müddət:{' '}
                            <span className="font-mono font-semibold text-[#1A1413]">
                              {v.duration.toFixed(1)} san
                            </span>
                            {' · '}
                            Döngü:{' '}
                            <span className="font-semibold text-[#1A1413]">
                              {v.maxLoops !== null ? `${v.maxLoops} dəfə` : 'Sınırsız'}
                            </span>
                          </p>

                          <p className="text-xs text-[#6B5F5D] tabular-nums">
                            Bitmə:{' '}
                            <span
                              className={`font-semibold ${
                                expired ? 'text-[#C81D11]' : 'text-[#1A1413]'
                              }`}
                            >
                              {formatExpiryLabel(v.expiresAt)}
                              {expired ? ' (Müddəti bitib)' : ''}
                            </span>
                            {' · '}
                            Düymələr:{' '}
                            <span className="font-mono font-semibold text-[#1A1413]">
                              {v.hotspots?.length || 0}
                            </span>
                          </p>
                        </div>

                        {isEditing ? (
                          <div className="space-y-2 border-t border-[#F4ECEA] pt-3">
                            {v.mediaType === 'image' && (
                              <input
                                type="number"
                                min="1"
                                max={MAX_VIDEO_DURATION_SEC}
                                step="1"
                                value={editBannerDuration}
                                onChange={(e) => setEditBannerDuration(e.target.value)}
                                placeholder={`Müddət (1-${MAX_VIDEO_DURATION_SEC} san)`}
                                className="w-full rounded-md border border-[#E2D8D5] bg-[#FAF8F7] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#C81D11]"
                              />
                            )}
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={editBannerLoops}
                              onChange={(e) => setEditBannerLoops(e.target.value)}
                              placeholder="Döngü sayı (boş = sınırsız)"
                              className="w-full rounded-md border border-[#E2D8D5] bg-[#FAF8F7] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#C81D11]"
                            />
                            <input
                              type="datetime-local"
                              value={editBannerExpires}
                              onChange={(e) => setEditBannerExpires(e.target.value)}
                              className="w-full rounded-md border border-[#E2D8D5] bg-[#FAF8F7] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#C81D11]"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveBannerEdit(v)}
                                className="flex-1 rounded-lg bg-[#C81D11] px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Yadda saxla
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBannerId(null)}
                                className="rounded-lg border border-[#E2D8D5] px-3 py-1.5 text-xs font-semibold text-[#6B5F5D]"
                              >
                                Ləğv et
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 border-t border-[#F4ECEA] pt-3">
                            <button
                              type="button"
                              onClick={() => handleOpenHotspotsEditor(v, true)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#C81D11]/40 bg-[#FDF2F1] px-2.5 py-1.5 text-xs font-bold text-[#C81D11] hover:bg-[#FCE5E3]"
                            >
                              <MousePointerClick className="h-3.5 w-3.5" />
                              <span>Düymələr ({v.hotspots?.length || 0})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenHotspotsEditor(v, false)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2D8D5] px-2.5 py-1.5 text-xs font-semibold text-[#1A1413] hover:bg-[#FAF8F7]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Redaktə</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveVideo(v.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2D8D5] px-2.5 py-1.5 text-xs font-semibold text-[#C81D11] hover:bg-[#FDF2F1]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Sil</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== PROMO CODES TAB ==================== */}
        {activeTab === 'promos' && (
          <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <form
              onSubmit={handleAddPromo}
              className="space-y-4 rounded-2xl border border-[#ECE4E2] bg-white p-5 sm:p-6 self-start"
            >
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#1A1413]">
                  Yeni promo kod yarat
                </h2>
                <p className="text-xs text-[#6B5F5D]">
                  Promo kodlarda böyük və kiçik hərf fərqlənir (məs: <code className="font-mono font-bold">END10</code> ilə <code className="font-mono font-bold">end10</code> fərqlidir).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#6B5F5D]">
                  Promo kod (böyük/kiçik hərf önəmlidir)
                </label>
                <input
                  type="text"
                  value={promoCodeInput}
                  onChange={(e) => {
                    setPromoCodeInput(e.target.value);
                    if (promoError) setPromoError('');
                  }}
                  placeholder="Məs: Cengiz10"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">Endirim növü</label>
                  <select
                    value={promoType}
                    onChange={(e) => setPromoType(e.target.value as PromoDiscountType)}
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#C81D11] focus:bg-white"
                  >
                    <option value="percent">Faiz (%)</option>
                    <option value="fixed">Manat (₼)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Endirim ({promoType === 'percent' ? '%' : '₼'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={promoValue}
                    onChange={(e) => setPromoValue(e.target.value)}
                    placeholder={promoType === 'percent' ? '15' : '5'}
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Minimum sifariş (₼)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={promoMin}
                    onChange={(e) => setPromoMin(e.target.value)}
                    placeholder="Boş = limit yoxdur"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2.5 font-mono text-xs outline-none focus:border-[#C81D11] focus:bg-white tabular-nums sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Maksimum tətbiq (₼)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={promoMax}
                    onChange={(e) => setPromoMax(e.target.value)}
                    placeholder="Boş = limit yoxdur"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2.5 font-mono text-xs outline-none focus:border-[#C81D11] focus:bg-white tabular-nums sm:text-sm"
                  />
                </div>
              </div>

              <p className="text-[11px] text-[#6B5F5D]">
                Minimum və maksimum xanaları boş buraxılarsa, həmin promo kod üçün limit olmayacaq.
              </p>

              {promoError && (
                <p className="text-xs font-semibold text-[#C81D11]" role="alert">
                  {promoError}
                </p>
              )}

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#C81D11] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#9E140B]"
              >
                <Plus className="h-4 w-4" />
                <span>Promo kod əlavə et</span>
              </button>
            </form>

            <div className="space-y-3">
              <h2 className="font-display text-lg font-bold text-[#1A1413]">
                Aktiv promo kodlar ({promoCodes.length})
              </h2>

              {promoCodes.length === 0 ? (
                <div className="rounded-2xl border border-[#ECE4E2] bg-white p-10 text-center text-sm text-[#6B5F5D]">
                  Hələ promo kod yaradılmayıb.
                </div>
              ) : (
                promoCodes.map((promo) => (
                  <div
                    key={promo.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#ECE4E2] bg-white p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-base font-bold text-[#C81D11]">
                          {promo.code}
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#1A1413] tabular-nums">
                          {promo.type === 'percent'
                            ? `${promo.value}% endirim`
                            : `${formatAZN(promo.value)} endirim`}
                        </span>
                      </div>
                      <p className="text-xs text-[#6B5F5D] tabular-nums">
                        Min sifariş:{' '}
                        <span className="font-semibold text-[#1A1413]">
                          {promo.minOrder !== null ? formatAZN(promo.minOrder) : 'Limit yoxdur'}
                        </span>
                        {' · '}
                        Max tətbiq:{' '}
                        <span className="font-semibold text-[#1A1413]">
                          {promo.maxOrder !== null ? formatAZN(promo.maxOrder) : 'Limit yoxdur'}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#8A7D7A]">Böyük və kiçik hərf fərqlənir</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemovePromo(promo.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2D8D5] px-3 py-1.5 text-xs font-semibold text-[#C81D11] hover:bg-[#FDF2F1]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Sil</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== PROFILE & PASSWORD TAB ==================== */}
        {activeTab === 'profile' && (
          <div className="grid gap-6 md:grid-cols-2">
            {/* Avatar Card */}
            <div className="space-y-5 rounded-2xl border border-[#ECE4E2] bg-white p-6">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#1A1413]">Profil şəkli</h2>
                <p className="text-sm text-[#6B5F5D]">
                  Bu şəkil saytın sol üst küncündəki profil düyməsində görünəcək.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-[#C81D11] bg-[#FAF8F7]">
                  {config.profileAvatar ? (
                    <img
                      src={config.profileAvatar}
                      alt="Profil şəkli"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#C81D11]">
                      <User className="h-10 w-10" />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#C81D11] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#9E140B]"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Şəkli dəyiş</span>
                  </button>
                  {config.profileAvatar && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#E2D8D5] px-4 py-2 text-xs font-semibold text-[#C81D11] hover:bg-[#FDF2F1]"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Sil</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="border-t border-[#ECE4E2] pt-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-[#1A1413]">Panel səsi</p>
                    <p className="text-xs text-[#6B5F5D]">
                      Profil panelində əməliyyat səslərini açıb bağlayın.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                      config.panelSoundEnabled
                        ? 'bg-[#C81D11] text-white'
                        : 'border border-[#E2D8D5] bg-[#FAF8F7] text-[#6B5F5D]'
                    }`}
                  >
                    {config.panelSoundEnabled ? (
                      <>
                        <Volume2 className="h-4 w-4" />
                        <span>Açıq</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="h-4 w-4" />
                        <span>Bağlı</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Password & Phone Column */}
            <div className="space-y-6">
              {/* WhatsApp Phone Number Card */}
              <form
                onSubmit={handlePhoneSubmit}
                className="space-y-4 rounded-2xl border border-[#ECE4E2] bg-white p-6"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[#1A1413]">
                    WhatsApp sifariş nömrəsi
                  </h2>
                  <p className="text-sm text-[#6B5F5D]">
                    Sifarişlərin və çek mesajlarının göndəriləcəyi telefon nömrəsini buradan
                    dəyişin.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Telefon nömrəsi
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5F5D]" />
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (phoneError) setPhoneError('');
                      }}
                      placeholder="060-272-00-22"
                      className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] py-2.5 pl-10 pr-3.5 font-mono text-sm outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                    />
                  </div>
                </div>

                {phoneError && (
                  <p className="text-xs font-semibold text-[#C81D11]" role="alert">
                    {phoneError}
                  </p>
                )}

                <button
                  type="submit"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#C81D11] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#9E140B]"
                >
                  <Save className="h-4 w-4" />
                  <span>Nömrəni yadda saxla</span>
                </button>
              </form>

              {/* Password Card */}
              <form
                onSubmit={handlePasswordSubmit}
                autoComplete="off"
                className="space-y-4 rounded-2xl border border-[#ECE4E2] bg-white p-6"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[#1A1413]">Şifrəni dəyiş</h2>
                  <p className="text-sm text-[#6B5F5D]">
                    Profil panelinə giriş şifrəsini buradan yeniləyə bilərsiniz.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">Cari şifrə</label>
                  <input
                    type="password"
                    name="profile_current_pw"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    value={currentPw}
                    onChange={(e) => {
                      setCurrentPw(e.target.value);
                      if (pwError) setPwError('');
                    }}
                    placeholder="Cari şifrənizi yazın"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">Yeni şifrə</label>
                  <input
                    type="password"
                    name="profile_new_pw"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    value={newPw}
                    onChange={(e) => {
                      setNewPw(e.target.value);
                      if (pwError) setPwError('');
                    }}
                    placeholder="Yeni şifrə"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Yeni şifrə (təkrar)
                  </label>
                  <input
                    type="password"
                    name="profile_confirm_pw"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    value={confirmPw}
                    onChange={(e) => {
                      setConfirmPw(e.target.value);
                      if (pwError) setPwError('');
                    }}
                    placeholder="Yeni şifrəni təkrar yazın"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm outline-none focus:border-[#C81D11] focus:bg-white"
                  />
                </div>

                {pwError && (
                  <p className="text-xs font-semibold text-[#C81D11]" role="alert">
                    {pwError}
                  </p>
                )}

                <button
                  type="submit"
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#1A1413] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#C81D11]"
                >
                  <Save className="h-4 w-4" />
                  <span>Şifrəni yenilə</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      <BannerMediaEditorModal
        open={editorState.open}
        mode={editorState.mode}
        mediaType={editorState.mediaType}
        file={editorState.file}
        existingUrl={editorState.targetItem?.url}
        existingName={editorState.targetItem?.name}
        existingDuration={editorState.targetItem?.duration}
        existingMaxLoops={editorState.targetItem?.maxLoops ?? null}
        existingExpiresAt={editorState.targetItem?.expiresAt ?? null}
        existingHotspots={editorState.targetItem?.hotspots || []}
        initialImageDuration={bannerMediaDuration}
        initialMaxLoops={bannerMaxLoops}
        initialExpiresAt={bannerExpiresAt}
        autoStartDrawing={editorState.autoStartDrawing}
        defaultWhatsappDisplay={config.whatsappDisplay}
        onClose={() =>
          setEditorState((prev) => ({
            ...prev,
            open: false,
            file: null,
            targetItem: null,
            autoStartDrawing: false,
          }))
        }
        onSaveNew={handleSaveNewFromEditor}
        onSaveEdit={handleSaveEditFromEditor}
      />
    </div>
  );
}
