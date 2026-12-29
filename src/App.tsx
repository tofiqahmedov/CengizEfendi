import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, ShoppingBag, Truck, User } from 'lucide-react';
import { AdminProfilePanel } from './components/AdminProfilePanel';
import { CartDrawer } from './components/CartDrawer';
import { FlyingCartLayer } from './components/FlyingCartLayer';
import { PasswordModal } from './components/PasswordModal';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ProductOptionsModal } from './components/ProductOptionsModal';
import { SplashScreen } from './components/SplashScreen';
import { VideoBanner } from './components/VideoBanner';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  DEFAULT_SPLASH_DURATION_SEC,
  MAIN_LOGO_URL,
  SAMPLE_PRODUCTS,
  WHATSAPP_DISPLAY,
  buildCartItemKey,
  formatAZN,
  getDiscountedPrice,
  getOptionsTotal,
  normalizePhoneToE164,
  pickOpeningSplashDuration,
  pickRandomSplashDuration,
  readCachedSplashDurations,
} from './constants';
import { playPanelSound } from './utils/sounds';
import {
  REALTIME_SYNC_CHANNEL,
  REALTIME_SYNC_EVENT,
  deleteBannerVideoFromSupabase,
  deleteMenuGroupById,
  deleteProductById,
  deletePromoCodeById,
  loadAdminState,
  putMenuGroup,
  putProduct,
  putPromoCode,
  reorderMenuGroups,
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
  MenuGroup,
  MenuProduct,
  ProductOption,
  PromoCode,
} from './types';

export default function App() {
  // Splash screen: random configured duration (default 2s, 1 in 50 visits is always 5s)
  const [splashVisible, setSplashVisible] = useState(true);
  const [isInitialSplash, setIsInitialSplash] = useState(true);
  const [splashLabel, setSplashLabel] = useState('Səhifə yüklənir...');
  const [splashDurationSec, setSplashDurationSec] = useState<number>(DEFAULT_SPLASH_DURATION_SEC);

  // Persisted owner/profile-panel data (loaded from Supabase)
  const [config, setConfig] = useState<AdminConfig>({
    passwordHash: 'REPLACE_WITH_BCRYPT_HASH',
    profileAvatar: null,
    panelSoundEnabled: true,
    whatsappDisplay: WHATSAPP_DISPLAY,
    splashDurations: [],
  });
  const activeWhatsappDisplay = config.whatsappDisplay?.trim() || WHATSAPP_DISPLAY;
  const activeWhatsappE164 = normalizePhoneToE164(activeWhatsappDisplay);
  const [products, setProducts] = useState<MenuProduct[]>(SAMPLE_PRODUCTS);
  const [menuGroups, setMenuGroups] = useState<MenuGroup[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [videos, setVideos] = useState<BannerVideoItem[]>([]);

  // Transient customer session state (CLEARED on page reload/re-entry!)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<MenuProduct | null>(null);
  const [optionModalState, setOptionModalState] = useState<{
    product: MenuProduct | null;
    initialQty: number;
  }>({ product: null, initialQty: 1 });
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  // Fly-to-cart animation state
  const [flyingItems, setFlyingItems] = useState<FlyingItem[]>([]);
  const [cartBump, setCartBump] = useState(false);
  const cartButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuSectionRef = useRef<HTMLElement | null>(null);
  const groupSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimerRef = useRef<number | null>(null);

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

    // Pick opening splash duration immediately from cache + 1-in-50 guaranteed 5s rule
    const cachedSplash = readCachedSplashDurations();
    const mountTime = Date.now();
    const openingChoice = pickOpeningSplashDuration(cachedSplash);
    let splashFinished = false;
    let splashSyncedFromServer = false;
    setSplashDurationSec(openingChoice.durationSec);

    let splashTimer = window.setTimeout(() => {
      splashFinished = true;
      if (active) setSplashVisible(false);
    }, Math.round(openingChoice.durationSec * 1000));

    const applyLatestState = async () => {
      const state = await loadAdminState();
      if (!active || state.syncError) return;
      setConfig(state.config);
      setProducts(state.products);
      setMenuGroups(state.menuGroups);
      setPromoCodes(state.promoCodes);
      setVideos(state.videos);

      // If this is a fresh device whose cache didn't match Supabase yet, seamlessly apply server splash duration
      if (!splashSyncedFromServer && !splashFinished && !openingChoice.isRareFiveSec) {
        splashSyncedFromServer = true;
        const cachedKey = cachedSplash.join(',');
        const serverKey = state.config.splashDurations.join(',');
        if (cachedKey !== serverKey && state.config.splashDurations.length > 0) {
          const nextSec = pickRandomSplashDuration(state.config.splashDurations);
          const elapsedMs = Date.now() - mountTime;
          const remainingMs = Math.max(300, Math.round(nextSec * 1000) - elapsedMs);
          setSplashDurationSec(nextSec);
          window.clearTimeout(splashTimer);
          splashTimer = window.setTimeout(() => {
            splashFinished = true;
            if (active) setSplashVisible(false);
          }, remainingMs);
        }
      }
    };

    const scheduleSync = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        applyLatestState().catch(() => {});
      }, 250);
    };

    // Initial load
    applyLatestState();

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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_groups' }, () => {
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
    const unitPrice = getDiscountedPrice(prod) + getOptionsTotal(item.selectedOptions);
    return sum + unitPrice * item.quantity;
  }, 0);

  // Build ordered storefront menu groups (+ unassigned bucket when groups exist)
  const orderedGroups = [...menuGroups].sort((a, b) => a.sortOrder - b.sortOrder);
  const assignedProductIds = new Set<string>();
  const displayGroups = orderedGroups
    .map((group) => {
      const seenInGroup = new Set<string>();
      const items = group.productIds
        .map((id) => {
          if (seenInGroup.has(id)) return undefined;
          const prod = productMap.get(id);
          if (!prod) return undefined;
          seenInGroup.add(id);
          assignedProductIds.add(id);
          return prod;
        })
        .filter((p): p is MenuProduct => Boolean(p));
      return { id: group.id, name: group.name, items };
    })
    .filter((group) => group.items.length > 0);

  const unassignedProducts =
    displayGroups.length > 0
      ? products.filter((p) => !assignedProductIds.has(p.id))
      : [];

  const navGroups =
    displayGroups.length > 0 && unassignedProducts.length > 0
      ? [...displayGroups, { id: '__other__', name: 'Digər məhsullar', items: unassignedProducts }]
      : displayGroups;

  const navGroupIdsKey = navGroups.map((g) => g.id).join('|');

  useEffect(() => {
    if (!navGroupIdsKey || adminOpen) return;
    const ids = navGroupIdsKey.split('|');

    const updateActiveFromScroll = () => {
      const offsetLine = 175;
      let current = ids[0];
      for (const id of ids) {
        const el = groupSectionRefs.current[id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= offsetLine) {
          current = id;
        }
      }
      setActiveGroupId((prev) => (prev === current ? prev : current));
    };

    updateActiveFromScroll();
    window.addEventListener('scroll', updateActiveFromScroll, { passive: true });
    return () => window.removeEventListener('scroll', updateActiveFromScroll);
  }, [navGroupIdsKey, adminOpen]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const handleJumpToGroup = (groupId: string) => {
    setActiveGroupId(groupId);
    const el = groupSectionRefs.current[groupId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setHighlightedGroupId(null);
      window.requestAnimationFrame(() => {
        setHighlightedGroupId(groupId);
      });
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedGroupId((prev) => (prev === groupId ? null : prev));
      }, 900);
    }
  };

  const commitAddToCart = useCallback(
    (
      product: MenuProduct,
      quantity: number,
      selectedOptions: ProductOption[],
      sourceRect: DOMRect | null
    ) => {
      const key = buildCartItemKey(product.id, selectedOptions);
      setCart((prev) => {
        const existing = prev.find((item) => item.key === key);
        if (existing) {
          return prev.map((item) =>
            item.key === key ? { ...item, quantity: item.quantity + quantity } : item
          );
        }
        return [...prev, { key, productId: product.id, quantity, selectedOptions }];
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

  const handleAddToCart = useCallback(
    (product: MenuProduct, quantity: number, sourceRect: DOMRect | null) => {
      if (product.options && product.options.length > 0) {
        setOptionModalState({ product, initialQty: quantity });
        return;
      }
      commitAddToCart(product, quantity, [], sourceRect);
    },
    [commitAddToCart]
  );

  const handleFlyingComplete = useCallback((id: string) => {
    setFlyingItems((prev) => prev.filter((item) => item.id !== id));
    setCartBump(false);
    window.requestAnimationFrame(() => {
      setCartBump(true);
    });
  }, []);

  const handleUpdateQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === cartKey ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.key !== cartKey));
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

  const handleUpdateConfig = async (
    next: AdminConfig,
    options?: { requireSplashColumn?: boolean }
  ) => {
    await saveAdminConfig(next, options);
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

  const handleSaveGroup = async (group: MenuGroup) => {
    await putMenuGroup(group);
    setMenuGroups((prev) => {
      const idx = prev.findIndex((g) => g.id === group.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = group;
        return copy;
      }
      return [...prev, group];
    });
  };

  const handleDeleteGroup = async (id: string) => {
    await deleteMenuGroupById(id);
    setMenuGroups((prev) => prev.filter((g) => g.id !== id));
  };

  const handleReorderGroups = async (ordered: MenuGroup[]) => {
    await reorderMenuGroups(ordered);
    setMenuGroups(ordered);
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
        durationSec={splashDurationSec}
      />

      {adminOpen ? (
        <AdminProfilePanel
          config={config}
          products={products}
          menuGroups={menuGroups}
          promoCodes={promoCodes}
          videos={videos}
          onExit={handleExitAdmin}
          onUpdateConfig={handleUpdateConfig}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onSaveGroup={handleSaveGroup}
          onDeleteGroup={handleDeleteGroup}
          onReorderGroups={handleReorderGroups}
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
              ) : displayGroups.length > 0 ? (
                <>
                  {/* Sticky Menu Group Navigation Bar */}
                  <div className="sticky top-16 z-30 -mx-5 mb-8 border-b border-[#ECE4E2] bg-white/95 px-5 py-3 backdrop-blur-sm sm:-mx-8 sm:px-8">
                    <div
                      className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      role="tablist"
                      aria-label="Menyu qrupları"
                    >
                      {navGroups.map((group) => {
                        const isActive = (activeGroupId ?? navGroups[0]?.id) === group.id;
                        return (
                          <button
                            key={group.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => handleJumpToGroup(group.id)}
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                              isActive
                                ? 'border-[#C81D11] bg-[#C81D11] text-white shadow-sm'
                                : 'border-[#E2D8D5] bg-[#FAF8F7] text-[#4E4340] hover:border-[#C81D11] hover:text-[#C81D11]'
                            }`}
                          >
                            <span>{group.name}</span>
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                isActive ? 'text-white/85' : 'text-[#8A7D7A]'
                              }`}
                            >
                              ({group.items.length})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Grouped Sections — ONE heading at the top of each group */}
                  <div className="space-y-12">
                    {navGroups.map((group) => (
                      <div
                        key={group.id}
                        ref={(el) => {
                          groupSectionRefs.current[group.id] = el;
                        }}
                        className={`scroll-mt-36 rounded-2xl transition-all ${
                          highlightedGroupId === group.id ? 'animate-group-focus' : ''
                        }`}
                      >
                        <div className="mb-5 flex items-baseline justify-between gap-3 border-b border-[#ECE4E2] pb-2.5">
                          <h3 className="font-display text-2xl font-extrabold tracking-tight text-[#1A1413]">
                            {group.name}
                          </h3>
                          <span className="font-mono text-xs font-semibold text-[#8A7D7A] tabular-nums">
                            {group.items.length} məhsul
                          </span>
                        </div>

                        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                          {group.items.map((product) => {
                            const inCart = cart
                              .filter((c) => c.productId === product.id)
                              .reduce((sum, c) => sum + c.quantity, 0);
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
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {products.map((product) => {
                    const inCart = cart
                      .filter((c) => c.productId === product.id)
                      .reduce((sum, c) => sum + c.quantity, 0);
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
            <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-8 sm:py-6">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
                <img
                  src={MAIN_LOGO_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="h-11 w-auto rounded-md border border-white/20 object-contain"
                />
                <div className="space-y-0.5 text-sm text-white/90">
                  <p className="font-display text-base font-bold text-white">{BRAND_NAME}</p>
                  <p className="flex items-center gap-1.5 text-xs">
                    <Truck className="h-3.5 w-3.5" />
                    <span>Bütün sifarişlərdə çatdırılma pulsuzdur</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-start gap-1.5 sm:items-end">
                <a
                  href={`https://wa.me/${activeWhatsappE164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-bold text-[#C81D11] transition hover:bg-[#FAF8F7]"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="font-mono tabular-nums">{activeWhatsappDisplay}</span>
                </a>
                <p className="text-[11px] text-white/75">
                  © {new Date().getFullYear()} {BRAND_NAME}
                </p>
              </div>
            </div>

            <div className="border-t border-white/15 bg-[#C81D11]">
              <div className="mx-auto flex max-w-5xl items-center justify-center px-3 py-1.5 sm:py-2">
                <img
                  src="/assets/aistudio/image_23d44f2b_0eedd1af.jpg"
                  alt="Vercel, Google, Supabase, GitHub — Created by Tofiq Ahmedov"
                  className="h-14 w-auto max-w-full object-contain sm:h-16 md:h-[76px]"
                />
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

          <ProductOptionsModal
            product={optionModalState.product}
            initialQuantity={optionModalState.initialQty}
            onClose={() => setOptionModalState({ product: null, initialQty: 1 })}
            onConfirm={commitAddToCart}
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
