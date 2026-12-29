import {
  BRAND_NAME,
  MAIN_LOGO_URL,
  evaluatePromoCode,
  getDiscountedPrice,
  getOptionsTotal,
} from '../constants';
import type { CartItem, MenuProduct, ProductOption, PromoCode } from '../types';

export interface ReceiptImageData {
  orderNumber: string;
  dateStr: string;
  timeStr: string;
  cart: CartItem[];
  products: MenuProduct[];
  appliedPromo: PromoCode | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerNote: string;
}

export interface GeneratedReceiptResult {
  orderNumber: string;
  blob: Blob;
  dataUrl: string;
  file: File;
  finalTotal: number;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (!words[0]) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function formatAZNPlain(amount: number): string {
  return `${(Number.isFinite(amount) ? amount : 0).toFixed(2)} AZN`;
}

export async function generateReceiptImage(
  input: ReceiptImageData
): Promise<GeneratedReceiptResult> {
  const {
    orderNumber,
    dateStr,
    timeStr,
    cart,
    products,
    appliedPromo,
    customerName,
    customerPhone,
    customerAddress,
    customerNote,
  } = input;

  // Ensure webfonts are loaded before drawing for crisp typography
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const logoImg = await loadImage(MAIN_LOGO_URL);
  const productMap = new Map(products.map((p) => [p.id, p]));

  const items = cart
    .map((ci) => {
      const prod = productMap.get(ci.productId);
      if (!prod || ci.quantity <= 0) return null;
      const selectedOptions: ProductOption[] = ci.selectedOptions || [];
      const optionsTotal = getOptionsTotal(selectedOptions);
      const unitPrice = Number((getDiscountedPrice(prod) + optionsTotal).toFixed(2));
      const lineOriginal = (prod.price + optionsTotal) * ci.quantity;
      const lineFinal = unitPrice * ci.quantity;
      return {
        name: prod.discountPercent > 0 ? `${prod.name} (-${prod.discountPercent}%)` : prod.name,
        options: selectedOptions,
        qty: ci.quantity,
        unitPrice,
        lineOriginal,
        lineFinal,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const originalSubtotal = items.reduce((s, it) => s + it.lineOriginal, 0);
  const afterProductDiscount = items.reduce((s, it) => s + it.lineFinal, 0);
  const productSavings = Math.max(0, Number((originalSubtotal - afterProductDiscount).toFixed(2)));
  const promoEval = evaluatePromoCode(appliedPromo, afterProductDiscount);
  const promoSavings = promoEval.valid ? promoEval.discountAmount : 0;
  const finalTotal = Math.max(0, Number((afterProductDiscount - promoSavings).toFixed(2)));

  // Logical canvas coordinates (drawn at 2x scale for crisp Retina quality)
  const W = 720;
  const PAD = 44;
  const INNER_W = W - PAD * 2;
  const BRAND_RED = '#D63E13';
  const BRAND_DEEP = '#C81D11';
  const INK = '#1A1413';
  const MUTED = '#5D5250';
  const SOFT_BEIGE = '#FAF1EA';
  const TABLE_HEAD_BG = '#F5F2EF';
  const BORDER = '#D7CFCB';

  // Measure dynamic heights using a scratch canvas
  const scratch = document.createElement('canvas');
  const sCtx = scratch.getContext('2d')!;

  sCtx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  const customerLines: string[] = [
    `Müştəri: ${customerName.trim() || 'Qeyd edilməyib'}`,
    `Telefon: ${customerPhone.trim() || 'Qeyd edilməyib'}`,
    `Ünvan: ${customerAddress.trim() || 'Qeyd edilməyib'}`,
  ];
  if (customerNote.trim()) {
    customerLines.push(`Qeyd: ${customerNote.trim()}`);
  }
  const wrappedCustomerLines = customerLines.flatMap((line) => wrapText(sCtx, line, INNER_W - 44));
  const customerBoxH = 60 + wrappedCustomerLines.length * 30 + 18;

  sCtx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
  const nameColMaxW = 300;
  const rowMetrics = items.map((item) => {
    sCtx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    const wrappedName = wrapText(sCtx, item.name, nameColMaxW);
    sCtx.font = '400 15px "Plus Jakarta Sans", system-ui, sans-serif';
    const wrappedOptions = item.options.flatMap((opt) => {
      const priceLabel = opt.price > 0 ? `+${formatAZNPlain(opt.price)}` : 'Pulsuz';
      return wrapText(sCtx, `+ ${opt.name} (${priceLabel})`, nameColMaxW - 14);
    });
    const contentH =
      wrappedName.length * 26 + (wrappedOptions.length > 0 ? 4 + wrappedOptions.length * 21 : 0);
    const height = Math.max(52, contentH + 26);
    return { item, wrappedName, wrappedOptions, height };
  });
  const tableRowsH = rowMetrics.reduce((s, r) => s + r.height, 0);

  const summaryExtraRows =
    (productSavings > 0 ? 1 : 0) + (appliedPromo && promoEval.valid && promoSavings > 0 ? 1 : 0);
  const summaryBoxH = 92 + summaryExtraRows * 36 + 68 + 20;

  const headerH = 190;
  const titleBlockH = 104;
  const metaBoxH = 92;
  const tableHeaderH = 48;
  const footerH = 104;

  const H =
    headerH +
    14 +
    titleBlockH +
    16 +
    metaBoxH +
    26 +
    customerBoxH +
    28 +
    tableHeaderH +
    tableRowsH +
    30 +
    summaryBoxH +
    footerH;

  const SCALE = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);

  // Clean outer white receipt sheet
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 0, 0, W, H, 22);
  ctx.fill();

  // Clip to rounded sheet for header & bottom edge bars
  ctx.save();
  drawRoundedRect(ctx, 0, 0, W, H, 22);
  ctx.clip();

  // 1. Top Red Header Banner
  const grad = ctx.createLinearGradient(0, 0, W, headerH);
  grad.addColorStop(0, '#DC4112');
  grad.addColorStop(1, BRAND_DEEP);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);

  if (logoImg) {
    const targetH = 152;
    const aspect = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight);
    const drawW = Math.min(W - 80, targetH * aspect);
    const drawH = drawW / aspect;
    ctx.drawImage(logoImg, (W - drawW) / 2, (headerH - drawH) / 2, drawW, drawH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 40px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(BRAND_NAME, W / 2, headerH / 2 + 12);
  }

  // Thin red stripe below header (matching sample double-line style)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, headerH, W, 6);
  ctx.fillStyle = BRAND_RED;
  ctx.fillRect(0, headerH + 6, W, 4);

  let y = headerH + 14;

  // 2. Title: SİFARİŞ QƏBZİ + diamond ornament
  ctx.fillStyle = INK;
  ctx.font = '800 38px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SİFARİŞ QƏBZİ', W / 2, y + 54);

  // Ornamental hairline with center diamond
  const ornY = y + 78;
  ctx.strokeStyle = BRAND_RED;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 110, ornY);
  ctx.lineTo(W / 2 - 14, ornY);
  ctx.moveTo(W / 2 + 14, ornY);
  ctx.lineTo(W / 2 + 110, ornY);
  ctx.stroke();

  ctx.fillStyle = BRAND_RED;
  ctx.beginPath();
  ctx.moveTo(W / 2, ornY - 7);
  ctx.lineTo(W / 2 + 7, ornY);
  ctx.lineTo(W / 2, ornY + 7);
  ctx.lineTo(W / 2 - 7, ornY);
  ctx.closePath();
  ctx.fill();

  y += titleBlockH + 16;

  // 3. Soft tinted Date / Time / Order Number pill box
  ctx.fillStyle = SOFT_BEIGE;
  drawRoundedRect(ctx, PAD, y, INNER_W, metaBoxH, 12);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Tarix: ${dateStr}    |    Saat: ${timeStr}`, W / 2, y + 36);

  ctx.font = '600 21px "Plus Jakarta Sans", system-ui, sans-serif';
  const prefixText = 'Sifariş №: ';
  const numText = `#${orderNumber}`;
  const totalMetaW = ctx.measureText(prefixText).width + ctx.measureText(numText).width;
  const startMetaX = (W - totalMetaW) / 2;
  ctx.textAlign = 'left';
  ctx.font = '500 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(prefixText, startMetaX, y + 69);
  const numX = startMetaX + ctx.measureText(prefixText).width;
  ctx.font = '800 21px "JetBrains Mono", monospace';
  ctx.fillText(numText, numX, y + 69);

  y += metaBoxH + 26;

  // 4. Customer Info Box
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, PAD, y, INNER_W, customerBoxH, 12);
  ctx.fill();
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = '800 19px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('MÜŞTƏRİ MƏLUMATLARI', PAD + 22, y + 36);

  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#2B2322';
  let cy = y + 68;
  for (const line of wrappedCustomerLines) {
    ctx.fillText(line, PAD + 22, cy);
    cy += 30;
  }

  y += customerBoxH + 28;

  // 5. Table Header
  ctx.fillStyle = TABLE_HEAD_BG;
  drawRoundedRect(ctx, PAD, y, INNER_W, tableHeaderH, 6);
  ctx.fill();

  const colProductX = PAD + 14;
  const colQtyX = PAD + 345;
  const colPriceX = PAD + 495;
  const colTotalX = PAD + INNER_W - 14;

  ctx.fillStyle = INK;
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Məhsul', colProductX, y + 31);
  ctx.textAlign = 'center';
  ctx.fillText('Say', colQtyX + 35, y + 31);
  ctx.textAlign = 'right';
  ctx.fillText('Qiymət', colPriceX, y + 31);
  ctx.fillText('Məbləğ', colTotalX, y + 31);

  y += tableHeaderH;

  // 6. Table Rows
  for (let i = 0; i < rowMetrics.length; i++) {
    const { item, wrappedName, wrappedOptions, height } = rowMetrics[i];
    const rowMidY = y + height / 2 + 6;
    const totalTextH =
      wrappedName.length * 26 + (wrappedOptions.length > 0 ? 4 + wrappedOptions.length * 21 : 0);
    let textY = y + (height - totalTextH) / 2 + 19;

    ctx.fillStyle = INK;
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    wrappedName.forEach((ln) => {
      ctx.fillText(ln, colProductX, textY);
      textY += 26;
    });

    if (wrappedOptions.length > 0) {
      textY += 2;
      ctx.fillStyle = MUTED;
      ctx.font = '400 15px "Plus Jakarta Sans", system-ui, sans-serif';
      wrappedOptions.forEach((optLine) => {
        ctx.fillText(optLine, colProductX + 12, textY);
        textY += 21;
      });
    }

    ctx.fillStyle = MUTED;
    ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${item.qty} ədəd`, colQtyX + 35, rowMidY);

    ctx.fillStyle = INK;
    ctx.font = '500 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(formatAZNPlain(item.unitPrice), colPriceX, rowMidY);

    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText(formatAZNPlain(item.lineFinal), colTotalX, rowMidY);

    y += height;

    // Row divider
    ctx.save();
    ctx.strokeStyle = i === rowMetrics.length - 1 ? '#BFB5B1' : '#E7DFDC';
    ctx.lineWidth = 1.2;
    if (i === rowMetrics.length - 1) {
      ctx.setLineDash([6, 5]);
    }
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(PAD + INNER_W, y);
    ctx.stroke();
    ctx.restore();
  }

  y += 30;

  // 7. Totals Summary Box (red border + solid red total highlight bar)
  ctx.fillStyle = SOFT_BEIGE;
  drawRoundedRect(ctx, PAD, y, INNER_W, summaryBoxH, 14);
  ctx.fill();
  ctx.strokeStyle = BRAND_RED;
  ctx.lineWidth = 2;
  ctx.stroke();

  let sy = y + 36;
  const drawSummaryRow = (label: string, value: string, color = INK, boldValue = true) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(label, PAD + 24, sy);

    ctx.textAlign = 'right';
    ctx.font = `${boldValue ? '700' : '500'} 20px "JetBrains Mono", monospace`;
    ctx.fillText(value, PAD + INNER_W - 24, sy);
    sy += 36;
  };

  drawSummaryRow('Cəmi:', formatAZNPlain(originalSubtotal));

  if (productSavings > 0) {
    drawSummaryRow('Məhsul endirimi:', `-${formatAZNPlain(productSavings)}`, BRAND_DEEP);
  }

  if (appliedPromo && promoEval.valid && promoSavings > 0) {
    drawSummaryRow(`Promo kod (${appliedPromo.code}):`, `-${formatAZNPlain(promoSavings)}`, BRAND_DEEP);
  }

  drawSummaryRow('Çatdırılma:', 'Pulsuz', INK);

  // Solid red final amount bar
  const totalBarY = sy - 8;
  const totalBarH = 56;
  const barGrad = ctx.createLinearGradient(PAD + 14, totalBarY, PAD + INNER_W - 14, totalBarY);
  barGrad.addColorStop(0, '#DC4112');
  barGrad.addColorStop(1, BRAND_DEEP);
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, PAD + 14, totalBarY, INNER_W - 28, totalBarH, 10);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = '800 23px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('ÜMUMİ MƏBLƏĞ:', PAD + 30, totalBarY + 36);

  ctx.textAlign = 'right';
  ctx.font = '800 25px "JetBrains Mono", monospace';
  ctx.fillText(formatAZNPlain(finalTotal), PAD + INNER_W - 30, totalBarY + 36);

  y += summaryBoxH;

  // 8. Footer Thank-You Line
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Nuş olsun! Bizi seçdiyiniz üçün təşəkkür edirik.', W / 2, y + 48);

  // Dotted red line & bottom red band
  const dotY = H - 24;
  ctx.save();
  ctx.strokeStyle = BRAND_RED;
  ctx.lineWidth = 4;
  ctx.setLineDash([2, 9]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(16, dotY);
  ctx.lineTo(W - 16, dotY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = BRAND_RED;
  ctx.fillRect(0, H - 10, W, 10);

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Qəbz şəklini yaratmaq olmadı.'));
    }, 'image/png');
  });

  const file = new File([blob], `sifaris-qebzi-${orderNumber}.png`, { type: 'image/png' });

  return {
    orderNumber,
    blob,
    dataUrl,
    file,
    finalTotal,
  };
}
