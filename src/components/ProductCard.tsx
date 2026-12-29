import { useRef, useState } from 'react';
import { Images, Plus, ShoppingBag } from 'lucide-react';
import { CHEF_HEAD_RED_URL, formatAZN, getDiscountedPrice } from '../constants';
import type { MenuProduct } from '../types';

interface ProductCardProps {
  product: MenuProduct;
  quantityInCart: number;
  onOpenDetail: (product: MenuProduct) => void;
  onAddToCart: (product: MenuProduct, quantity: number, sourceRect: DOMRect | null) => void;
}

export function ProductCard({
  product,
  quantityInCart,
  onOpenDetail,
  onAddToCart,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const coverImage = !imgError && product.images.length > 0 ? product.images[0] : null;
  const hasDiscount = product.discountPercent > 0;
  const finalPrice = getDiscountedPrice(product);

  const handleQuickAdd = () => {
    const rect = addButtonRef.current?.getBoundingClientRect() ?? null;
    onAddToCart(product, 1, rect);
  };

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#ECE4E2] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      {/* Image area (4:3 uniform aspect ratio) */}
      <button
        type="button"
        onClick={() => onOpenDetail(product)}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-[#FAF8F7] text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#C81D11]"
        aria-label={`${product.name} haqqında ətraflı bax`}
      >
        {coverImage ? (
          <img
            src={coverImage}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#FAF4F3] p-6 text-center">
            <img
              src={CHEF_HEAD_RED_URL}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="h-16 w-16 object-contain opacity-80 mix-blend-multiply"
            />
            <span className="text-xs font-medium text-[#6B5F5D]">{product.name}</span>
          </div>
        )}

        {/* Single quiet discount tag only when discounted */}
        {hasDiscount && (
          <span className="absolute left-3 top-3 rounded-md bg-[#C81D11] px-2.5 py-1 font-mono text-xs font-semibold text-white shadow-sm tabular-nums">
            -{product.discountPercent}%
          </span>
        )}

        {/* Subtle gallery photo count affordance */}
        {product.images.length > 1 && (
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
            <Images className="h-3.5 w-3.5" />
            <span>{product.images.length}</span>
          </span>
        )}
      </button>

      {/* Card body */}
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="block w-full text-left focus-visible:outline-none"
          >
            <h3 className="font-display text-lg font-bold leading-snug text-[#1A1413] transition-colors group-hover:text-[#C81D11]">
              {product.name}
            </h3>
          </button>

          {product.ingredients && (
            <p className="line-clamp-2 text-sm leading-relaxed text-[#6B5F5D]">
              {product.ingredients}
            </p>
          )}

          {product.options && product.options.length > 0 && (
            <p className="text-xs font-semibold text-[#C81D11]">
              + {product.options.length} əlavə seçim mövcuddur
            </p>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-[#F4ECEA] pt-4">
          <div className="flex flex-col">
            {hasDiscount && (
              <span className="font-mono text-xs text-[#8A7D7A] line-through tabular-nums">
                {formatAZN(product.price)}
              </span>
            )}
            <span className="font-mono text-lg font-bold text-[#C81D11] tabular-nums">
              {formatAZN(finalPrice)}
            </span>
          </div>

          <button
            ref={addButtonRef}
            type="button"
            onClick={handleQuickAdd}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#C81D11] px-4 py-2.5 text-xs font-bold text-white transition-all duration-150 hover:bg-[#9E140B] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81D11] whitespace-nowrap shrink-0 sm:text-sm"
          >
            {quantityInCart > 0 ? (
              <>
                <ShoppingBag className="h-4 w-4" />
                <span className="tabular-nums">Əlavə et ({quantityInCart})</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                <span>Səbətə əlavə et</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
