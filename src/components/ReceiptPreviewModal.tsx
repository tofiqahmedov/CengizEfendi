import { useState } from 'react';
import { Check, Copy, Download, Loader2, MessageCircle, Share2, X } from 'lucide-react';
import { BRAND_NAME, formatAZN, normalizePhoneToE164 } from '../constants';
import type { GeneratedReceiptResult } from '../utils/receiptGenerator';

export type ReceiptOrderMode = 'receipt' | 'message';

interface ReceiptPreviewModalProps {
  open: boolean;
  mode: ReceiptOrderMode;
  loading: boolean;
  receipt: GeneratedReceiptResult | null;
  uploadedUrl: string | null;
  uploadPending: boolean;
  whatsappDisplay: string;
  orderTextSummary: string;
  onClose: () => void;
}

export function ReceiptPreviewModal({
  open,
  mode,
  loading,
  receipt,
  uploadedUrl,
  uploadPending,
  whatsappDisplay,
  orderTextSummary,
  onClose,
}: ReceiptPreviewModalProps) {
  const [copiedImg, setCopiedImg] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [shareNote, setShareNote] = useState('');

  if (!open) return null;

  const whatsappE164 = normalizePhoneToE164(whatsappDisplay);

  const canShareFiles =
    Boolean(receipt?.file) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    (() => {
      try {
        return navigator.canShare({ files: [receipt!.file] });
      } catch {
        return false;
      }
    })();

  // For "Mesaj ilə": direct WhatsApp chat to configured profile phone number WITH text receipt + PNG link
  const whatsappTextWithLink = uploadedUrl
    ? `${orderTextSummary}\n\nQəbz şəkli (link):\n${uploadedUrl}`
    : orderTextSummary;

  const whatsappHref = `https://wa.me/${whatsappE164}?text=${encodeURIComponent(
    whatsappTextWithLink
  )}`;

  const handleDownload = () => {
    if (!receipt) return;
    const a = document.createElement('a');
    a.href = receipt.dataUrl;
    a.download = `sifaris-qebzi-${receipt.orderNumber}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyImage = async () => {
    if (!receipt) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': receipt.blob })]);
        setCopiedImg(true);
        window.setTimeout(() => setCopiedImg(false), 1800);
      }
    } catch {
      // ignore if browser blocks image clipboard
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappTextWithLink);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareReceiptPng = async () => {
    if (!receipt) return;
    setShareNote('');
    if (canShareFiles) {
      try {
        await navigator.share({
          title: `Sifariş qəbzi #${receipt.orderNumber}`,
          text: `${BRAND_NAME} — Sifariş qəbzi #${receipt.orderNumber} (${formatAZN(
            receipt.finalTotal
          )})`,
          files: [receipt.file],
        });
      } catch {
        // User cancelled share sheet
      }
      return;
    }

    // Fallback on browsers that cannot share PNG files natively
    handleDownload();
    setShareNote(
      'Bu brauzerdə birbaşa şəkil paylaşımı dəstəklənmir. Qəbz PNG kimi endirildi — WhatsApp-da kontakt seçib şəkli göndərə bilərsiniz.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sifariş qəbzi"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-modal-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#ECE4E2] px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1A1413]">
              {mode === 'receipt' ? 'Qəbz ilə göndər' : 'Mesaj ilə göndər'}{' '}
              {receipt ? `#${receipt.orderNumber}` : ''}
            </h2>
            <p className="text-xs text-[#6B5F5D]">
              {mode === 'receipt'
                ? 'Qəbz şəklini göndərmək üçün WhatsApp-da kontakt seçin.'
                : `Mesaj və qəbz linki ${whatsappDisplay} nömrəsinə açılacaq.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6B5F5D] hover:bg-[#FAF8F7] hover:text-[#1A1413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Receipt preview image */}
        <div className="flex-1 overflow-y-auto bg-[#FAF4F0] p-4 sm:p-5">
          {loading || !receipt ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#C81D11]" />
              <p className="text-sm font-medium text-[#6B5F5D]">Qəbz hazırlanır...</p>
            </div>
          ) : (
            <div className="mx-auto max-w-[360px] overflow-hidden rounded-xl shadow-lg">
              <img
                src={receipt.dataUrl}
                alt={`Sifariş qəbzi #${receipt.orderNumber}`}
                className="block h-auto w-full"
              />
            </div>
          )}
        </div>

        {/* Actions */}
        {receipt && (
          <div className="space-y-2.5 border-t border-[#ECE4E2] bg-white px-5 py-4">
            {mode === 'receipt' ? (
              <>
                <button
                  type="button"
                  onClick={handleShareReceiptPng}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C81D11] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#9E140B] active:scale-[0.98]"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Qəbz şəklini göndər (kontakt seç)</span>
                </button>

                {shareNote && (
                  <p className="text-center text-xs font-medium text-[#C81D11]">{shareNote}</p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 text-xs font-bold text-[#1A1413] hover:bg-[#ECE4E2]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Qəbzi yüklə (PNG)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyImage}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 text-xs font-bold text-[#1A1413] hover:bg-[#ECE4E2]"
                  >
                    {copiedImg ? (
                      <Check className="h-3.5 w-3.5 text-[#C81D11]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedImg ? 'Kopyalandı' : 'Şəkli kopyala'}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C81D11] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#9E140B] active:scale-[0.98] ${
                    uploadPending ? 'pointer-events-none opacity-80' : ''
                  }`}
                >
                  {uploadPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Qəbz linki hazırlanır...</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-4 w-4" />
                      <span className="tabular-nums">Mesaj və link göndər ({whatsappDisplay})</span>
                    </>
                  )}
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 text-xs font-bold text-[#1A1413] hover:bg-[#ECE4E2]"
                  >
                    {copiedText ? (
                      <Check className="h-3.5 w-3.5 text-[#C81D11]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedText ? 'Kopyalandı' : 'Mesajı kopyala'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 text-xs font-bold text-[#1A1413] hover:bg-[#ECE4E2]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Qəbzi yüklə (PNG)</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
