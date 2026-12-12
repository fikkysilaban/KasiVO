import "server-only";
import bwipjs from "bwip-js/node";

/** Valid EAN-13 (13 digits with the right check digit) prints as EAN-13; anything else as Code 128. */
export function isEan13(code: string) {
  if (!/^\d{13}$/.test(code)) return false;
  const d = code.split("").map(Number);
  const sum = d.slice(0, 12).reduce((a, n, i) => a + n * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === d[12];
}

/** Barcode as an SVG string (vector, prints sharp on thermal and laser printers). */
export function barcodeSvg(code: string) {
  return bwipjs.toSVG({
    bcid: isEan13(code) ? "ean13" : "code128",
    text: code,
    height: 9,
    includetext: true,
    textxalign: "center",
    textsize: 8,
  });
}
