import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { CHEF_HEAD_RED_URL, formatAZN, getDiscountedPrice, getOptionsTotal } from '../constants';
import type { MenuProduct, ProductOption } from '../types';

interface ProductOptionsModalProps {
  product: MenuProduct | null;
  initialQuantity?: number;
  onClose: () => void;
  onConfirm: (
    product: MenuProduct,
    quantity: number,
    selectedOptions: ProductOption[],
    sourceRect: DOMRect | null
  ) => void;
}

export function ProductOptionsModal({
  product,
  initialQuantity = 1,
  onClose,
  onConfirm,
}: ProductOptionsModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState<number>(initialQuantity);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!product) return;
    setSelectedIds([]);
    setQuantity(Math.max(1, initialQuantity));
  }, [product?.id, initialQuantity]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const options = product.options || [];
  const basePrice = getDiscountedPrice(product);
  const hasDiscount = product.discountPercent > 0;
  const selectedOptions = options.filter((o) => selectedIds.includes(o.id));
  const optionsTotal = getOptionsTotal(selectedOptions);
  const unitTotal = Number((basePrice + optionsTotal).toFixed(2));
  const lineTotal = Number((unitTotal * quantity).toFixed(2));

  const toggleOption = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    const rect = confirmBtnRef.current?.getBoundingClientRect() ?? null;
    onConfirm(product, quantity, selectedOptions, rect);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[92] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-options-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-modal-in"
      >
        {/* Header */}
        <div className="flex items-start gap-3 border-b border-[#ECE4E2] p-4 sm:p-5">
          <img
            src={product.images[0] || CHEF_HEAD_RED_URL}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="h-16 w-16 shrink-0 rounded-xl bg-[#FAF8F7] object-cover"
          />
          <div className="min-w-0 flex-1">
            <h2
              id="product-options-title"
              className="font-display text-lg font-extrabold leading-tight text-[#1A1413]"
            >
              {product.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B5F5D]">
              İstədiyiniz əlavələri seçin (istəyə bağlı)
            </p>
            <div className="mt-1 flex items-center gap-2 font-mono text-xs tabular-nums">
              <span className="font-bold text-[#C81D11]">{formatAZN(basePrice)}</span>
              {hasDiscount && (
                <span className="text-[#8A7D7A] line-through">{formatAZN(product.price)}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6B5F5D] hover:bg-[#FAF8F7] hover:text-[#1A1413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Options list */}
        <div className="flex-1 space-y-2 overflow-y-auto p-4 sm:p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
            Seçimlər ({options.length})
          </p>

          {options.map((option) => {
            const active = selectedIds.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => toggleOption(option.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition ${
                  active
                    ? 'border-[#C81D11] bg-[#FDF2F1]'
                    : 'border-[#ECE4E2] bg-white hover:border-[#C81D11]/50 hover:bg-[#FAF8F7]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                      active
                        ? 'border-[#C81D11] bg-[#C81D11] text-white'
                        : 'border-[#CFC4C0] bg-white'
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span className="text-sm font-semibold text-[#1A1413] truncate">
                    {option.name}
                  </span>
                </div>

                <span className="font-mono text-xs font-bold text-[#C81D11] tabular-nums whitespace-nowrap shrink-0">
                  {option.price > 0 ? `+${formatAZN(option.price)}` : 'Pulsuz'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer: qty + live total + confirm */}
        <div className="space-y-3 border-t border-[#ECE4E2] bg-[#FAF8F7] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold text-[#1A1413]">Say</span>
            <div className="flex items-center gap-1 rounded-lg border border-[#E2D8D5] bg-white p-1">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Sayı azalt"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#1A1413] hover:bg-[#FAF8F7]"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center font-mono text-sm font-bold tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                aria-label="Sayı artır"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#1A1413] hover:bg-[#FAF8F7]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            ref={confirmBtnRef}
            type="button"
            onClick={handleConfirm}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C81D11] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#9E140B] active:scale-[0.98]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="tabular-nums">
              Səbətə əlavə et · {formatAZN(lineTotal)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
