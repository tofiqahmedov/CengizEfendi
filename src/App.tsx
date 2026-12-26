import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, ShoppingBag, Truck, User } from 'lucide-react';
import { AdminProfilePanel } from './components/AdminProfilePanel';
import { CartDrawer } from './components/CartDrawer';
import { FlyingCartLayer } from './components/FlyingCartLayer';
import { PasswordModal } from './components/PasswordModal';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SplashScreen } from './components/SplashScreen';
import { VideoBanner } from './components/VideoBanner';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  SAMPLE_PRODUCTS,
  WHATSAPP_DISPLAY,
  formatAZN,
  getDiscountedPrice,
  normalizePhoneToE164,
} from './constants';
import { playPanelSound } from './utils/sounds';
import {
  REALTIME_SYNC_CHANNEL,
  REALTIME_SYNC_EVENT,
  deleteBannerVideoFromSupabase,
  deleteProductById,
  deletePromoCodeById,
  loadAdminState,
  putProduct,
  putPromoCode,
  saveAdminConfig,
  setActiveSyncChannel,
  updateBannerHotspots,
  updateBannerMediaSettings,
  uploadBannerMediaToSupabase,
} from './utils/storage';
import { supabase, verifyPasswordAgainstStored } from './utils/supabase';
import type {
  AdminConfig,
  BannerHotspot,
  BannerMediaType,
  BannerVideoItem,
  CartItem,
  FlyingItem,
  MenuProduct,
  PromoCode,
} from './types';

export default function App() {
  // Splash screen: 2s on initial open, brief transition between major pages
  const [splashVisible, setSplashVisible] = useState(true);
  const [isInitialSplash, setIsInitialSplash] = useState(true);
  const [splashLabel, setSplashLabel] = useState('Səhifə yüklənir...');

  // Persisted owner/profile-panel data (loaded from Supabase)
  const [config, setConfig] = useState<AdminConfig>({
    passwordHash: 'REPLACE_WITH_BCRYPT_HASH',
    profileAvatar: null,
    panelSoundEnabled: true,
    whatsappDisplay: WHATSAPP_DISPLAY,
  });
  const activeWhatsappDisplay = config.whatsappDisplay?.trim() || WHATSAPP_DISPLAY;
  const activeWhatsappE164 = normalizePhoneToE164(activeWhatsappDisplay);
  const [products, setProducts] = useState<MenuProduct[]>(SAMPLE_PRODUCTS);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [videos, setVideos] = useState<BannerVideoItem[]>([]);

  // Transient customer session state (CLEARED on page reload/re-entry!)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<MenuProduct | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  // Fly-to-cart animation state
  const [flyingItems, setFlyingItems] = useState<FlyingItem[]>([]);
  const [cartBump, setCartBump] = useState(false);
  const cartButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuSectionRef = useRef<HTMLElement | null>(null);

  const showTransitionSplash = useCallback((label: string, durationMs = 650) => {
    setIsInitialSplash(false);
    setSplashLabel(label);
    setSplashVisible(true);
    window.setTimeout(() => {
      setSplashVisible(false);
    }, durationMs);
  }, []);

  // Load persisted profile-panel state from Supabase + subscribe for real-time cross-device updates
  useEffect(() => {
    let active = true;
    let debounceTimer: number | null = null;

    const applyLatestState = async () => {
      const state = await loadAdminState();
      if (!active || state.syncError) return;
      setConfig(state.config);
      setProducts(state.products);
      setPromoCodes(state.promoCodes);
      setVideos(state.videos);
    };

    const scheduleSync = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        applyLatestState().catch(() => {});
      }, 250);
    };

    // Initial load
    applyLatestState();

    // Exact 2-second initial splash
    const splashTimer = window.setTimeout(() => {
      if (active) setSplashVisible(false);
    }, 2000);

    // 1. Live Broadcast channel (works instantly across devices even without publication SQL)
    const syncChannel = supabase
      .channel(REALTIME_SYNC_CHANNEL)
      .on('broadcast', { event: REALTIME_SYNC_EVENT }, () => {
        scheduleSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_config' }, () => {
        scheduleSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        scheduleSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_images' }, () => {
        scheduleSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'promo_codes' }, () => {
        scheduleSync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'banner_videos' }, () => {
        scheduleSync();
      })
      .subscribe();

    setActiveSyncChannel(syncChannel);

    // Also re-sync immediately when returning to the tab or reconnecting
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleSync();
    };
    const handleFocus = () => scheduleSync();
    const handleOnline = () => scheduleSync();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.clearTimeout(splashTimer);
      if (debounceTimer) window.clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      setActiveSyncChannel(null);
      supabase.removeChannel(syncChannel);
    };
  }, []);

  // Keep selectedProduct synced if edited inside admin
  useEffect(() => {
    if (!selectedProduct) return;
    const latest = products.find((p) => p.id === selectedProduct.id);
    if (!latest) setSelectedProduct(null);
    else if (latest !== selectedProduct) setSelectedProduct(latest);
  }, [products, selectedProduct]);

  // Remove deleted promo code if it was applied in cart
  useEffect(() => {
    if (!appliedPromo) return;
    const exists = promoCodes.find((p) => p.id === appliedPromo.id);
    if (!exists) setAppliedPromo(null);
  }, [promoCodes, appliedPromo]);

  // Cart derived metrics
  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const productMap = new Map(products.map((p) => [p.id, p]));
  const totalCartPrice = cart.reduce((sum, item) => {
    const prod = productMap.get(item.productId);
    if (!prod) return sum;
    return sum + getDiscountedPrice(prod) * item.quantity;
  }, 0);

  const handleAddToCart = useCallback(
    (product: MenuProduct, quantity: number, sourceRect: DOMRect | null) => {
      setCart((prev) => {
        const existing = prev.find((item) => item.productId === product.id);
        if (existing) {
          return prev.map((item) =>
            item.productId === product.id
              ? { ...item, quantity: item.quantity + quantity }
              : item
          );
        }
        return [...prev, { productId: product.id, quantity }];
      });

      const targetRect = cartButtonRef.current?.getBoundingClientRect();
      if (sourceRect && targetRect) {
        const id = `fly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setFlyingItems((prev) => [
          ...prev,
          {
            id,
            image: product.images[0] || CHEF_HEAD_RED_URL,
            startX: sourceRect.left + sourceRect.width / 2,
            startY: sourceRect.top + sourceRect.height / 2,
            endX: targetRect.left + targetRect.width / 2,
            endY: targetRect.top + targetRect.height / 2,
          },
        ]);
      } else {
        setCartBump(false);
        window.requestAnimationFrame(() => setCartBump(true));
      }
    },
    []
  );

  const handleFlyingComplete = useCallback((id: string) => {
    setFlyingItems((prev) => prev.filter((item) => item.id !== id));
    setCartBump(false);
    window.requestAnimationFrame(() => {
      setCartBump(true);
    });
  }, []);

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
    setAppliedPromo(null);
  };

  const handleScrollToMenu = () => {
    menuSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ---------------- ADMIN PERSISTENCE HANDLERS (SUPABASE) ---------------- */

  const handleVerifyPassword = async (inputPassword: string): Promise<boolean> => {
    const ok = await verifyPasswordAgainstStored(inputPassword, config.passwordHash);
    if (ok) {
      playPanelSound('open', config.panelSoundEnabled);
      setPasswordModalOpen(false);
      showTransitionSplash('Profil açılır...', 650);
      window.setTimeout(() => {
        setAdminOpen(true);
      }, 150);
      return true;
    }
    playPanelSound('error', config.panelSoundEnabled);
    return false;
  };

  const handleExitAdmin = () => {
    showTransitionSplash('Menyuya qayıdılır...', 600);
    window.setTimeout(() => {
      setAdminOpen(false);
    }, 120);
  };

  const handleUpdateConfig = async (next: AdminConfig) => {
    await saveAdminConfig(next);
    setConfig(next);
  };

  const handleSaveProduct = async (product: MenuProduct) => {
    await putProduct(product);
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === product.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = product;
        return copy;
      }
      return [...prev, product];
    });
  };

  const handleDeleteProduct = async (id: string) => {
    await deleteProductById(id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    setCart((prev) => prev.filter((c) => c.productId !== id));
  };

  const handleAddBannerMedia = async (input: {
    file: File;
    mediaType: BannerMediaType;
    duration: number;
    maxLoops: number | null;
    expiresAt: number | null;
    hotspots: BannerHotspot[];
  }) => {
    const created = await uploadBannerMediaToSupabase(input);
    setVideos((prev) => [...prev, created]);
  };

  const handleUpdateBannerMedia = async (
    id: string,
    updates: {
      duration: number;
      maxLoops: number | null;
      expiresAt: number | null;
      hotspots?: BannerHotspot[];
    }
  ) => {
    await updateBannerMediaSettings(id, updates);
    setVideos((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              duration: updates.duration,
              maxLoops: updates.maxLoops,
              expiresAt: updates.expiresAt,
              hotspots: updates.hotspots !== undefined ? updates.hotspots : item.hotspots,
            }
          : item
      )
    );
  };

  const handleUpdateBannerHotspots = async (id: string, hotspots: BannerHotspot[]) => {
    await updateBannerHotspots(id, hotspots);
    setVideos((prev) =>
      prev.map((item) => (item.id === id ? { ...item, hotspots } : item))
    );
  };

  const handleDeleteVideo = async (id: string) => {
    const target = videos.find((v) => v.id === id);
    if (!target) return;
    await deleteBannerVideoFromSupabase(target);
    setVideos((prev) => prev.filter((v) => v.id !== id));
  };

  const handleSavePromo = async (promo: PromoCode) => {
    await putPromoCode(promo);
    setPromoCodes((prev) => [promo, ...prev]);
  };

  const handleDeletePromo = async (id: string) => {
    await deletePromoCodeById(id);
    setPromoCodes((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <>
      <SplashScreen
        visible={splashVisible}
        isInitial={isInitialSplash}
        label={splashLabel}
      />

      {adminOpen ? (
        <AdminProfilePanel
          config={config}
          products={products}
          promoCodes={promoCodes}
          videos={videos}
          onExit={handleExitAdmin}
          onUpdateConfig={handleUpdateConfig}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onAddBannerMedia={handleAddBannerMedia}
          onUpdateBannerMedia={handleUpdateBannerMedia}
          onUpdateBannerHotspots={handleUpdateBannerHotspots}
          onDeleteVideo={handleDeleteVideo}
          onSavePromo={handleSavePromo}
          onDeletePromo={handleDeletePromo}
        />
      ) : (
        <div className="flex min-h-screen flex-col bg-white text-[#1A1413]">
          {/* Single-row sticky top header */}
          <header className="sticky top-0 z-40 border-b border-[#ECE4E2] bg-white/95 backdrop-blur-sm">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-8">
              {/* Zone 1: Top-left profile button + cleaned brand logo */}
              <div className="flex items-center gap-3 min-w-0 shrink-0">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  aria-label="Profil"
                  title="Profil"
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#E2D8D5] bg-[#FAF8F7] text-[#6B5F5D] transition-all hover:border-[#C81D11] hover:text-[#C81D11] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81D11]"
                >
                  {config.profileAvatar ? (
                    <img
                      src={config.profileAvatar}
                      alt="Profil şəkli"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-5 w-5" />
                  )}
                </button>

                <a
                  href="#top"
                  className="flex items-center gap-2 shrink-0 focus-visible:outline-none"
                >
                  <img
                    src={MAIN_LOGO_URL}
                    alt={BRAND_NAME}
                    referrerPolicy="no-referrer"
                    className="h-10 w-auto rounded-md object-contain sm:h-11"
                  />
                </a>
              </div>

              {/* Zone 2: Concise single-line navigation links */}
              <nav className="hidden items-center gap-7 text-sm font-semibold text-[#6B5F5D] md:flex">
                <a
                  href="#menyu"
                  className="transition-colors hover:text-[#C81D11] whitespace-nowrap shrink-0"
                >
                  Menyu
                </a>
                <a
                  href="#catdirilma"
                  className="transition-colors hover:text-[#C81D11] whitespace-nowrap shrink-0"
                >
                  Çatdırılma
                </a>
                <a
                  href="#elaqe"
                  className="transition-colors hover:text-[#C81D11] whitespace-nowrap shrink-0"
                >
                  Əlaqə
                </a>
              </nav>

              {/* Zone 3: Single primary Cart CTA (target for fly-to-cart) */}
              <button
                ref={cartButtonRef}
                type="button"
                onClick={() => setCartOpen(true)}
                onAnimationEnd={() => setCartBump(false)}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#C81D11] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#9E140B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81D11] whitespace-nowrap shrink-0 sm:text-sm ${
                  cartBump ? 'animate-cart-bump' : ''
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Səbətim</span>
                {totalCartItems > 0 && (
                  <span className="ml-0.5 rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#C81D11] tabular-nums">
                    {totalCartItems}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Main storefront content */}
          <main id="top" className="flex-1">
            {/* Uncloseable Top Banner Video Carousel / Red-and-White Hero */}
            <VideoBanner
              videos={videos}
              whatsappDisplay={activeWhatsappDisplay}
              onScrollToMenu={handleScrollToMenu}
            />

            {/* Menu Section */}
            <section
              id="menyu"
              ref={menuSectionRef}
              className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16"
            >
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#ECE4E2] pb-5">
                <div className="space-y-1.5">
                  <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#1A1413] sm:text-4xl">
                    Menyumuz
                  </h2>
                  <p className="text-sm text-[#6B5F5D]">
                    Məhsula toxunub şəkillərini sağa-sola çevirə və tərkibinə baxa bilərsiniz.
                  </p>
                </div>
                <p className="font-mono text-xs font-semibold text-[#6B5F5D] tabular-nums">
                  {products.length} məhsul · Çatdırılma pulsuz
                </p>
              </div>

              {products.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D8CAC7] bg-[#FAF8F7] px-6 py-16 text-center">
                  <img
                    src={CHEF_HEAD_RED_URL}
                    alt={BRAND_NAME}
                    referrerPolicy="no-referrer"
                    className="mx-auto mb-4 h-20 w-20 object-contain opacity-75 mix-blend-multiply"
                  />
                  <p className="font-display text-lg font-bold text-[#1A1413]">
                    Menyuda hələ məhsul yoxdur
                  </p>
                  <p className="mt-1 text-sm text-[#6B5F5D]">
                    Sol üst profil panelindən yeni məhsullar əlavə edə bilərsiniz.
                  </p>
                </div>
              ) : (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {products.map((product) => {
                    const inCart =
                      cart.find((c) => c.productId === product.id)?.quantity ?? 0;
                    return (
                      <ProductCard
                        key={product.id}
                        product={product}
                        quantityInCart={inCart}
                        onOpenDetail={setSelectedProduct}
                        onAddToCart={handleAddToCart}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Clean Free Delivery & Ordering Info Section */}
            <section
              id="catdirilma"
              className="border-t border-[#ECE4E2] bg-[#FAF8F7]"
            >
              <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8 sm:py-16 md:grid-cols-3">
                <div className="space-y-2">
                  <p className="font-mono text-xs font-semibold text-[#C81D11]">01.</p>
                  <h3 className="font-display text-lg font-bold text-[#1A1413]">
                    Pulsuz çatdırılma
                  </h3>
                  <p className="text-sm leading-relaxed text-[#6B5F5D]">
                    Sifarişin məbləğindən asılı olmayaraq çatdırılma tamamilə pulsuzdur (0.00 ₼).
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-xs font-semibold text-[#C81D11]">02.</p>
                  <h3 className="font-display text-lg font-bold text-[#1A1413]">
                    Səbət və promo kod
                  </h3>
                  <p className="text-sm leading-relaxed text-[#6B5F5D]">
                    İstədiyiniz qədər məhsul seçin, varsa promo kodunuzu səbətdə daxil edib dərhal
                    yekun məbləği görün.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-xs font-semibold text-[#C81D11]">03.</p>
                  <h3 className="font-display text-lg font-bold text-[#1A1413]">
                    WhatsApp ilə hazır çek
                  </h3>
                  <p className="text-sm leading-relaxed text-[#6B5F5D]">
                    Sifariş düyməsinə basdıqda{' '}
                    <span className="font-mono font-bold text-[#1A1413] tabular-nums">
                      {activeWhatsappDisplay}
                    </span>{' '}
                    nömrəsi hazır sifariş çeki ilə açılır.
                  </p>
                </div>
              </div>
            </section>
          </main>

          {/* Clean Branded Footer */}
          <footer id="elaqe" className="bg-[#C81D11] text-white">
            <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center sm:px-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <img
                  src={MAIN_LOGO_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="h-12 w-auto rounded-md border border-white/20 object-contain"
                />
                <div className="space-y-1 text-sm text-white/90">
                  <p className="font-display text-base font-bold text-white">{BRAND_NAME}</p>
                  <p className="flex items-center gap-1.5 text-xs">
                    <Truck className="h-3.5 w-3.5" />
                    <span>Bütün sifarişlərdə çatdırılma pulsuzdur</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-start gap-2 sm:items-end">
                <a
                  href={`https://wa.me/${activeWhatsappE164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-[#C81D11] transition hover:bg-[#FAF8F7]"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="font-mono tabular-nums">{activeWhatsappDisplay}</span>
                </a>
                <p className="text-xs text-white/75">
                  © {new Date().getFullYear()} {BRAND_NAME}
                </p>
              </div>
            </div>
          </footer>

          {/* Compact mobile floating cart bar only when items are in cart */}
          {totalCartItems > 0 && !cartOpen && (
            <div className="fixed bottom-4 left-4 right-4 z-30 flex justify-center md:hidden">
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="flex min-h-[48px] w-full max-w-sm items-center justify-between gap-3 rounded-xl bg-[#C81D11] px-5 py-3 text-sm font-bold text-white shadow-xl"
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4" />
                  <span className="tabular-nums">Səbətim ({totalCartItems})</span>
                </span>
                <span className="font-mono tabular-nums">{formatAZN(totalCartPrice)}</span>
              </button>
            </div>
          )}

          {/* Modals & Drawers */}
          <ProductDetailModal
            product={selectedProduct}
            onClose={() => setSelectedProduct(null)}
            onAddToCart={handleAddToCart}
          />

          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            cart={cart}
            products={products}
            promoCodes={promoCodes}
            appliedPromo={appliedPromo}
            whatsappDisplay={activeWhatsappDisplay}
            onApplyPromo={setAppliedPromo}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={handleClearCart}
          />

          <PasswordModal
            open={passwordModalOpen}
            onClose={() => setPasswordModalOpen(false)}
            onVerify={handleVerifyPassword}
          />

          <FlyingCartLayer items={flyingItems} onComplete={handleFlyingComplete} />
        </div>
      )}
    </>
  );
}
