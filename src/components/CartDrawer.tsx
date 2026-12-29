import { useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  Minus,
  Plus,
  ReceiptText,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  buildWhatsAppReceipt,
  evaluatePromoCode,
  formatAZN,
  getDiscountedPrice,
  getOptionsTotal,
} from '../constants';
import {
  generateReceiptImage,
  type GeneratedReceiptResult,
} from '../utils/receiptGenerator';
import { uploadToSupabaseStorage } from '../utils/supabase';
import { ReceiptPreviewModal, type ReceiptOrderMode } from './ReceiptPreviewModal';
import type { CartItem, MenuProduct, PromoCode } from '../types';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  products: MenuProduct[];
  promoCodes: PromoCode[];
  appliedPromo: PromoCode | null;
  whatsappDisplay: string;
  onApplyPromo: (promo: PromoCode | null) => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  products,
  promoCodes,
  appliedPromo,
  whatsappDisplay,
  onApplyPromo,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}: CartDrawerProps) {
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  // Image receipt modal state
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptMode, setReceiptMode] = useState<ReceiptOrderMode>('receipt');
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [generatedReceipt, setGeneratedReceipt] = useState<GeneratedReceiptResult | null>(null);
  const [uploadedReceiptUrl, setUploadedReceiptUrl] = useState<string | null>(null);
  const [uploadPending, setUploadPending] = useState(false);

  if (!open) return null;

  const productMap = new Map(products.map((p) => [p.id, p]));
  const detailedItems = cart
    .map((item) => ({
      item,
      product: productMap.get(item.productId),
    }))
    .filter((entry): entry is { item: CartItem; product: MenuProduct } => Boolean(entry.product));

  const originalSubtotal = detailedItems.reduce((sum, entry) => {
    const optTotal = getOptionsTotal(entry.item.selectedOptions);
    return sum + (entry.product.price + optTotal) * entry.item.quantity;
  }, 0);
  const afterProductDiscount = detailedItems.reduce((sum, entry) => {
    const optTotal = getOptionsTotal(entry.item.selectedOptions);
    return sum + (getDiscountedPrice(entry.product) + optTotal) * entry.item.quantity;
  }, 0);
  const productSavings = Number((originalSubtotal - afterProductDiscount).toFixed(2));
  const totalCount = detailedItems.reduce((sum, entry) => sum + entry.item.quantity, 0);

  const promoEval = evaluatePromoCode(appliedPromo, afterProductDiscount);
  const promoSavings = promoEval.valid ? promoEval.discountAmount : 0;
  const finalTotal = Math.max(0, Number((afterProductDiscount - promoSavings).toFixed(2)));

  const receiptText = buildWhatsAppReceipt({
    cart,
    products,
    appliedPromo: promoEval.valid ? appliedPromo : null,
    customerName,
    customerPhone,
    customerAddress,
    customerNote,
    whatsappDisplay,
  });

  const handleApplyPromo = () => {
    const trimmed = promoInput.trim();
    if (!trimmed) {
      setPromoError('Zəhmət olmasa promo kodu daxil edin.');
      return;
    }

    // STRICTLY CASE-SENSITIVE match!
    const exactMatch = promoCodes.find((p) => p.code === trimmed);
    if (!exactMatch) {
      const caseInsensitiveHint = promoCodes.find(
        (p) => p.code.toLowerCase() === trimmed.toLowerCase()
      );
      if (caseInsensitiveHint) {
        setPromoError('Böyük və kiçik hərf fərqlənir. Promo kodu dəqiq yazın.');
      } else {
        setPromoError('Bu promo kod tapılmadı.');
      }
      return;
    }

    const evaluation = evaluatePromoCode(exactMatch, afterProductDiscount);
    if (!evaluation.valid) {
      setPromoError(evaluation.message);
      return;
    }

    setPromoError('');
    onApplyPromo(exactMatch);
    setPromoInput('');
  };

  const handleCopyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const handleStartOrderModal = async (mode: ReceiptOrderMode) => {
    setReceiptMode(mode);
    setReceiptModalOpen(true);
    setReceiptLoading(true);
    setGeneratedReceipt(null);
    setUploadedReceiptUrl(null);
    setUploadPending(false);

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`;
    const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const orderNumber = String(1000 + Math.floor(Math.random() * 9000));

    try {
      const result = await generateReceiptImage({
        orderNumber,
        dateStr,
        timeStr,
        cart,
        products,
        appliedPromo: promoEval.valid ? appliedPromo : null,
        customerName,
        customerPhone,
        customerAddress,
        customerNote,
      });
      setGeneratedReceipt(result);
      setReceiptLoading(false);

      // Upload PNG to Supabase Storage when sending via "Mesaj ilə" so the live link is attached in WhatsApp
      if (mode === 'message') {
        setUploadPending(true);
        try {
          const publicUrl = await uploadToSupabaseStorage(result.file, 'receipts');
          setUploadedReceiptUrl(publicUrl);
        } catch {
          // Non-blocking: message still sends without link if upload fails
        } finally {
          setUploadPending(false);
        }
      }
    } catch {
      setReceiptLoading(false);
      setReceiptModalOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Səbətim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl animate-drawer-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#ECE4E2] px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={MAIN_LOGO_URL}
              alt={BRAND_NAME}
              referrerPolicy="no-referrer"
              className="h-8 w-auto rounded object-contain shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#1A1413] truncate">
                Səbətim
              </h2>
              <p className="text-xs text-[#6B5F5D] tabular-nums">
                {totalCount} məhsul seçilib
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Səbəti bağla"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B5F5D] transition-colors hover:bg-[#FAF8F7] hover:text-[#1A1413] shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {detailedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#FAF4F3]">
                <ShoppingBag className="h-8 w-8 text-[#C81D11]" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-lg font-bold text-[#1A1413]">
                  Səbətiniz boşdur
                </p>
                <p className="text-sm text-[#6B5F5D]">
                  Menyudan sevdiyiniz çiğköftə məhsullarını əlavə edin.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-lg bg-[#C81D11] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#9E140B]"
              >
                Menyuya qayıt
              </button>
            </div>
          ) : (
            <>
              {/* Itemized List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
                    Seçilmiş məhsullar
                  </h3>
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="text-xs font-semibold text-[#C81D11] hover:underline"
                  >
                    Səbəti boşalt
                  </button>
                </div>

                {detailedItems.map(({ item, product }) => {
                  const selectedOptions = item.selectedOptions || [];
                  const optionsTotal = getOptionsTotal(selectedOptions);
                  const unitFinal = Number((getDiscountedPrice(product) + optionsTotal).toFixed(2));
                  const lineTotal = unitFinal * item.quantity;
                  return (
                    <div
                      key={item.key}
                      className="flex gap-3 rounded-xl border border-[#ECE4E2] bg-white p-3"
                    >
                      <img
                        src={product.images[0] || CHEF_HEAD_RED_URL}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 shrink-0 rounded-lg bg-[#FAF8F7] object-cover"
                      />
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#1A1413] truncate">
                              {product.name}
                            </p>
                            {selectedOptions.length > 0 && (
                              <ul className="mt-1 space-y-0.5 border-l-2 border-[#C81D11]/30 pl-2">
                                {selectedOptions.map((opt) => (
                                  <li
                                    key={opt.id}
                                    className="flex items-center justify-between gap-2 text-[11px] text-[#6B5F5D]"
                                  >
                                    <span className="truncate">+ {opt.name}</span>
                                    <span className="font-mono font-semibold text-[#C81D11] tabular-nums shrink-0">
                                      {opt.price > 0 ? `+${formatAZN(opt.price)}` : 'Pulsuz'}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <p className="mt-1 font-mono text-xs text-[#6B5F5D] tabular-nums">
                              {formatAZN(unitFinal)} / ədəd
                              {product.discountPercent > 0 ? ` · -${product.discountPercent}%` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.key)}
                            aria-label={`${product.name} sil`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8A7D7A] transition hover:bg-[#FDF2F1] hover:text-[#C81D11]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1 rounded-md border border-[#E2D8D5] p-0.5">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, -1)}
                              aria-label="Azalt"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#1A1413] hover:bg-[#FAF8F7]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-7 text-center font-mono text-xs font-bold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, 1)}
                              aria-label="Artır"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#1A1413] hover:bg-[#FAF8F7]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <span className="font-mono text-sm font-bold text-[#1A1413] tabular-nums">
                            {formatAZN(lineTotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Promo Code Section (strictly case-sensitive) */}
              <div className="space-y-2.5 border-t border-[#ECE4E2] pt-4">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-[#C81D11]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
                    Promo kod istifadə et
                  </h3>
                </div>
                <p className="text-[11px] text-[#6B5F5D]">
                  Diqqət: Promo kodlarda böyük və kiçik hərf fərqlənir.
                </p>

                {appliedPromo ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#C81D11]/30 bg-[#FDF2F1] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[#C81D11]">
                        {appliedPromo.code} ·{' '}
                        {appliedPromo.type === 'percent'
                          ? `${appliedPromo.value}%`
                          : formatAZN(appliedPromo.value)}
                      </p>
                      <p className="text-[11px] text-[#6B5F5D]">
                        {promoEval.valid
                          ? promoEval.message
                          : promoEval.message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyPromo(null);
                        setPromoError('');
                      }}
                      className="text-xs font-bold text-[#C81D11] hover:underline shrink-0"
                    >
                      Ləğv et
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value);
                        if (promoError) setPromoError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyPromo();
                        }
                      }}
                      placeholder="Promo kodu yazın"
                      className="min-w-0 flex-1 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm text-[#1A1413] outline-none transition focus:border-[#C81D11] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      className="min-h-[42px] rounded-lg bg-[#1A1413] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#C81D11] whitespace-nowrap shrink-0"
                    >
                      Tətbiq et
                    </button>
                  </div>
                )}

                {promoError && (
                  <p className="text-xs font-semibold text-[#C81D11]" role="alert">
                    {promoError}
                  </p>
                )}
              </div>

              {/* Optional delivery info for WhatsApp receipt */}
              <div className="space-y-2.5 border-t border-[#ECE4E2] pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5F5D]">
                  Sifariş məlumatları (istəyə bağlı)
                </h3>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Adınız"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Telefon nömrəniz (+994 ...)"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 font-mono text-sm text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white tabular-nums"
                />
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Çatdırılma ünvanı"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white"
                />
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Əlavə qeyd (acı olsun, limon çox olsun və s.)"
                  className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3.5 py-2.5 text-sm text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white"
                />
              </div>

              {/* Receipt Summary */}
              <div className="space-y-2.5 rounded-xl border border-dashed border-[#D8CAC7] bg-[#FAF8F7] p-4 text-sm">
                <div className="flex items-center justify-between text-[#6B5F5D]">
                  <span>Məhsul sayı</span>
                  <span className="font-mono font-semibold text-[#1A1413] tabular-nums">
                    {totalCount} ədəd
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#6B5F5D]">
                  <span>Ara cəm</span>
                  <span className="font-mono tabular-nums">{formatAZN(originalSubtotal)}</span>
                </div>
                {productSavings > 0 && (
                  <div className="flex items-center justify-between text-[#C81D11]">
                    <span>Məhsul endirimi</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatAZN(productSavings)}
                    </span>
                  </div>
                )}
                {appliedPromo && promoEval.valid && promoSavings > 0 && (
                  <div className="flex items-center justify-between text-[#C81D11]">
                    <span>Promo ({appliedPromo.code})</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatAZN(promoSavings)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between font-semibold text-[#C81D11]">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="h-4 w-4" />
                    Çatdırılma
                  </span>
                  <span className="font-mono tabular-nums">Pulsuz (0.00 ₼)</span>
                </div>

                <div className="flex items-center justify-between border-t border-[#E2D8D5] pt-2.5 text-base font-extrabold text-[#1A1413]">
                  <span>Yekun məbləğ</span>
                  <span className="font-mono text-lg text-[#C81D11] tabular-nums">
                    {formatAZN(finalTotal)}
                  </span>
                </div>
              </div>

              {/* Optional receipt text preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowReceiptPreview((s) => !s)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B5F5D] hover:text-[#1A1413]"
                  >
                    <ReceiptText className="h-4 w-4" />
                    <span>{showReceiptPreview ? 'Çeki gizlət' : 'WhatsApp çekini gör'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyReceipt}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C81D11] hover:underline"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Kopyalandı' : 'Çeki kopyala'}</span>
                  </button>
                </div>

                {showReceiptPreview && (
                  <pre className="whitespace-pre-wrap rounded-xl border border-[#ECE4E2] bg-white p-3.5 font-mono text-[11px] leading-relaxed text-[#3A302E]">
                    {receiptText}
                  </pre>
                )}
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer CTAs: Qəbz ilə (PNG contact picker) AND Mesaj ilə (direct phone + text + link) */}
        {detailedItems.length > 0 && (
          <div className="space-y-2 border-t border-[#ECE4E2] bg-white px-5 py-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleStartOrderModal('receipt')}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#C81D11] px-3 py-3 text-xs font-bold text-white shadow-md transition-all hover:bg-[#9E140B] active:scale-[0.98] sm:text-sm"
              >
                <ReceiptText className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Qəbz ilə</span>
              </button>

              <button
                type="button"
                onClick={() => handleStartOrderModal('message')}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-[#C81D11] bg-white px-3 py-3 text-xs font-bold text-[#C81D11] transition-all hover:bg-[#FDF2F1] active:scale-[0.98] sm:text-sm"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Mesaj ilə</span>
              </button>
            </div>
            <p className="text-center text-[11px] font-medium text-[#6B5F5D] tabular-nums">
              Yekun məbləğ:{' '}
              <span className="font-mono font-bold text-[#C81D11]">{formatAZN(finalTotal)}</span>
              {' · '}
              WhatsApp:{' '}
              <span className="font-mono font-bold text-[#1A1413]">{whatsappDisplay}</span>
            </p>
          </div>
        )}
      </div>

      <ReceiptPreviewModal
        open={receiptModalOpen}
        mode={receiptMode}
        loading={receiptLoading}
        receipt={generatedReceipt}
        uploadedUrl={uploadedReceiptUrl}
        uploadPending={uploadPending}
        whatsappDisplay={whatsappDisplay}
        orderTextSummary={receiptText}
        onClose={() => setReceiptModalOpen(false)}
      />
    </div>
  );
}
