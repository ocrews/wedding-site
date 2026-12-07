import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';

/**
 * Printable code slips: US Letter, 2 × 5 business-card-size slips (3.5" × 2") per page with crop
 * marks for hand cutting. No guest names on the slip, so a lost slip doesn't say whose it is; a
 * tiny envelope number in the corner lets you match slips to envelopes.
 */
export interface Slip {
  number: number;
  code: string;
}

const PT = 72;
const PAGE = { w: 8.5 * PT, h: 11 * PT };
const SLIP = { w: 3.5 * PT, h: 2 * PT };
const COLS = 2;
const ROWS = 5;
const ORIGIN = { x: (PAGE.w - COLS * SLIP.w) / 2, y: (PAGE.h - ROWS * SLIP.h) / 2 };
const INK = rgb(0.09, 0.27, 0.19); // forest green
const SOFT = rgb(0.45, 0.45, 0.45);
const MARK = 12; // crop mark length (pt), drawn in the margins only

export const slipUrl = (base: string, code: string) =>
  `${base.replace(/\/+$/, '')}/#code=${encodeURIComponent(code)}`;

function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const cell = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) {
        page.drawRectangle({
          x: x + c * cell,
          y: y + size - (r + 1) * cell,
          width: cell + 0.05,
          height: cell + 0.05,
          color: rgb(0, 0, 0),
        });
      }
    }
  }
}

function centered(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  cx: number,
  y: number,
  color = INK,
) {
  page.drawText(text, { x: cx - font.widthOfTextAtSize(text, size) / 2, y, size, font, color });
}

function cropMarks(page: PDFPage) {
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: SOFT });
  const gx = ORIGIN.x;
  const gy = ORIGIN.y;
  const gw = COLS * SLIP.w;
  const gh = ROWS * SLIP.h;
  for (let c = 0; c <= COLS; c++) {
    const x = gx + c * SLIP.w;
    line(x, gy - 4 - MARK, x, gy - 4);
    line(x, gy + gh + 4, x, gy + gh + 4 + MARK);
  }
  for (let r = 0; r <= ROWS; r++) {
    const y = gy + r * SLIP.h;
    line(gx - 4 - MARK, y, gx - 4, y);
    line(gx + gw + 4, y, gx + gw + 4 + MARK, y);
  }
}

export async function renderSlips(slips: Slip[], baseUrl: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('RSVP code slips');
  doc.setProducer('wedding-site');
  doc.setCreator('wedding-site');
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const mono = await doc.embedFont(StandardFonts.CourierBold);
  const host = new URL(baseUrl).host;

  const perPage = COLS * ROWS;
  for (let p = 0; p < Math.max(1, Math.ceil(slips.length / perPage)); p++) {
    const page = doc.addPage([PAGE.w, PAGE.h]);
    cropMarks(page);
    slips.slice(p * perPage, (p + 1) * perPage).forEach((s, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const x = ORIGIN.x + col * SLIP.w;
      const y = ORIGIN.y + (ROWS - 1 - row) * SLIP.h;
      const qr = 1.35 * PT;
      drawQr(page, slipUrl(baseUrl, s.code), x + 14, y + (SLIP.h - qr) / 2, qr);
      const cx = x + 14 + qr + (SLIP.w - 14 - qr) / 2;
      centered(page, 'Scan to RSVP', serif, 15, cx, y + 104);
      centered(page, 'or visit', sans, 7.5, cx, y + 88, SOFT);
      centered(page, host, sans, 8.5, cx, y + 77);
      centered(page, 'and enter your code', sans, 7.5, cx, y + 63, SOFT);
      centered(page, s.code, mono, 15, cx, y + 40);
      const n = String(s.number);
      page.drawText(n, {
        x: x + SLIP.w - 8 - sans.widthOfTextAtSize(n, 6),
        y: y + 7,
        size: 6,
        font: sans,
        color: SOFT,
      });
    });
  }
  return doc.save();
}
