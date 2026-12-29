import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag, Truck, X } from 'lucide-react';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  formatAZN,
  getDiscountedPrice,
} from '../constants';
import type { MenuProduct } from '../types';

interface ProductDetailModalProps {
  product: MenuProduct | null;
  onClose: () => void;
  onAddToCart: (product: MenuProduct, quantity: number, sourceRect: DOMRect | null) => void;
}

export function ProductDetailModal({ product, onClose, onAddToCart }: ProductDetailModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [imgErrors, setImgErrors] = useState<Record<number, boolean>>({});
  const dragStartXRef = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setQuantity(1);
    setImgErrors({});
    setDragOffset(0);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && product.images.length > 1) {
        setActiveIndex((prev) => (prev - 1 + product.images.length) % product.images.length);
      }
      if (e.key === 'ArrowRight' && product.images.length > 1) {
        setActiveIndex((prev) => (prev + 1) % product.images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const images = product.images;
  const hasMultiple = images.length > 1;
  const finalPrice = getDiscountedPrice(product);
  const hasDiscount = product.discountPercent > 0;

  const goPrev = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple) return;
    dragStartXRef.current = e.clientX;
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    setDragOffset(e.clientX - dragStartXRef.current);
  };

  const handlePointerUp = () => {
    if (dragStartXRef.current === null) return;
    if (dragOffset < -50) {
      goNext();
    } else if (dragOffset > 50) {
      goPrev();
    }
    dragStartXRef.current = null;
    setDragOffset(0);
  };

  const handleAdd = () => {
    const rect = addBtnRef.current?.getBoundingClientRect() ?? null;
    onAddToCart(product, quantity, rect);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-detail-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-modal-in"
      >
        {/* Modal Top Brand Bar */}
        <div className="flex items-center justify-between gap-4 border-b border-[#ECE4E2] px-5 py-3">
          <img
            src={MAIN_LOGO_URL}
            alt={BRAND_NAME}
            referrerPolicy="no-referrer"
            className="h-8 w-auto rounded object-contain"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B5F5D] transition-colors hover:bg-[#FAF8F7] hover:text-[#1A1413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content split */}
        <div className="grid flex-1 overflow-y-auto md:grid-cols-[1.1fr_0.9fr]">
          {/* Left: Swipeable Image Carousel */}
          <div className="flex flex-col bg-[#FAF8F7]">
            <div
              className="relative aspect-[4/3] w-full overflow-hidden select-none touch-pan-y md:flex-1 md:aspect-auto md:min-h-[340px]"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
            >
              {images.length > 0 ? (
                <div
                  className="flex h-full w-full transition-transform duration-300 ease-out"
                  style={{
                    transform: `translateX(calc(-${activeIndex * 100}% + ${dragOffset}px))`,
                  }}
                >
                  {images.map((src, idx) => (
                    <div key={`${src.slice(0, 32)}-${idx}`} className="h-full w-full shrink-0">
                      {!imgErrors[idx] ? (
                        <img
                          src={src}
                          alt={`${product.name} - şəkil ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          onError={() => setImgErrors((prev) => ({ ...prev, [idx]: true }))}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#FAF4F3]">
                          <img
                            src={CHEF_HEAD_RED_URL}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-20 w-20 object-contain opacity-75 mix-blend-multiply"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
                  <img
                    src={CHEF_HEAD_RED_URL}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 object-contain opacity-80 mix-blend-multiply"
                  />
                  <p className="text-sm font-medium text-[#6B5F5D]">Bu məhsul üçün şəkil əlavə edilməyib</p>
                </div>
              )}

              {hasDiscount && (
                <span className="absolute left-3.5 top-3.5 rounded-md bg-[#C81D11] px-2.5 py-1 font-mono text-xs font-semibold text-white shadow tabular-nums">
                  -{product.discountPercent}%
                </span>
              )}

              {hasMultiple && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    aria-label="Əvvəlki şəkil"
                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#1A1413] shadow-md transition hover:bg-[#C81D11] hover:text-white"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label="Növbəti şəkil"
                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#1A1413] shadow-md transition hover:bg-[#C81D11] hover:text-white"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {hasMultiple && (
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 backdrop-blur-xs">
                  {images.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`Şəkil ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeIndex ? 'w-5 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {hasMultiple && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-[#ECE4E2] bg-white p-3">
                {images.map((src, idx) => (
                  <button
                    key={`thumb-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`h-14 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                      idx === activeIndex
                        ? 'border-[#C81D11] opacity-100'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={src}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Purchase Module */}
          <div className="flex flex-col gap-5 p-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#6B5F5D]">
                {BRAND_NAME} · Pulsuz çatdırılma
              </p>
              <h2
                id="product-detail-title"
                className="font-display text-2xl font-extrabold leading-tight text-[#1A1413] sm:text-3xl"
              >
                {product.name}
              </h2>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="font-mono text-2xl font-bold text-[#C81D11] tabular-nums">
                {formatAZN(finalPrice)}
              </span>
              {hasDiscount && (
                <span className="font-mono text-sm text-[#8A7D7A] line-through tabular-nums">
                  {formatAZN(product.price)}
                </span>
              )}
            </div>

            <div className="space-y-2 border-t border-[#ECE4E2] pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
                İçindəkilər
              </h3>
              <p className="text-sm leading-relaxed text-[#3A302E]">
                {product.ingredients || 'Tərkib məlumatı əlavə edilməyib.'}
              </p>
            </div>

            {product.options && product.options.length > 0 && (
              <div className="space-y-1.5 border-t border-[#ECE4E2] pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
                  Əlavə seçimlər ({product.options.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {product.options.map((opt) => (
                    <span
                      key={opt.id}
                      className="rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-2.5 py-1 text-xs font-medium text-[#1A1413] tabular-nums"
                    >
                      {opt.name} ({opt.price > 0 ? `+${formatAZN(opt.price)}` : 'Pulsuz'})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-lg bg-[#FDF2F1] px-3.5 py-2.5 text-xs font-semibold text-[#C81D11]">
              <Truck className="h-4 w-4 shrink-0" />
              <span>Bu məhsulun çatdırılması pulsuzdur (0.00 ₼)</span>
            </div>

            <div className="mt-auto space-y-4 border-t border-[#ECE4E2] pt-5">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-semibold text-[#1A1413]">Say</span>
                <div className="flex items-center gap-1 rounded-lg border border-[#E2D8D5] p-1">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Sayı azalt"
                    className="flex h-9 w-9 items-center justify-center rounded-md text-[#1A1413] transition hover:bg-[#FAF8F7]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-10 text-center font-mono text-sm font-bold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                    aria-label="Sayı artır"
                    className="flex h-9 w-9 items-center justify-center rounded-md text-[#1A1413] transition hover:bg-[#FAF8F7]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                ref={addBtnRef}
                type="button"
                onClick={handleAdd}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-lg bg-[#C81D11] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#9E140B] active:scale-[0.98]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="tabular-nums">
                  {product.options && product.options.length > 0
                    ? `Seçim et və əlavə et · ${formatAZN(finalPrice * quantity)}`
                    : `Səbətə əlavə et · ${formatAZN(finalPrice * quantity)}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
