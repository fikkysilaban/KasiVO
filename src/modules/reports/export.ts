/** Excel (exceljs) and PDF (pdfkit) renderings of a ReportDoc. Numbers stay numbers in Excel. */
import "server-only";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { formatRupiah } from "@/lib/money";
import type { Column, ReportDoc, Row } from "./build";

const RUPIAH = '"Rp" #,##0;[Red]-"Rp" #,##0';
const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

function text(c: Column, v: Row[string]) {
  if (v == null || v === "") return "-";
  if (c.type === "money") return Number(v) === 0 ? formatRupiah(0) : formatRupiah(v);
  if (c.type === "number") return qty.format(Number(v));
  if (c.type === "percent") return `${String(v).replace(".", ",")}%`;
  return String(v);
}

export async function toXlsx(doc: ReportDoc, businessName: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "KasiVO";
  wb.created = new Date();
  for (const [i, t] of doc.tables.entries()) {
    const ws = wb.addWorksheet((i === 0 ? doc.title : t.title).replace(/[\\/?*[\]:]/g, "").slice(0, 31) || `Sheet${i + 1}`);
    ws.addRow([businessName]).font = { bold: true, size: 14 };
    ws.addRow([`${doc.title} · ${t.title}`]).font = { bold: true };
    ws.addRow([`${doc.outletLabel} · ${doc.period}`]).font = { color: { argb: "FF6B7280" } };
    if (i === 0) for (const k of doc.kpis) ws.addRow([k.label, k.type === "money" ? Number(k.value) : k.value]).getCell(2).numFmt = k.type === "money" ? RUPIAH : "General";
    ws.addRow([]);
    const header = ws.addRow(t.columns.map((c) => c.label));
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } }; });
    const put = (r: Row, bold = false) => {
      const row = ws.addRow(t.columns.map((c) => {
        const v = r[c.key];
        if (v == null || v === "") return null;
        return c.type === "text" ? String(v) : Number(v);
      }));
      t.columns.forEach((c, ci) => {
        const cell = row.getCell(ci + 1);
        if (c.type === "money") cell.numFmt = RUPIAH;
        if (c.type === "number") cell.numFmt = "#,##0.###";
        if (c.type === "percent") cell.numFmt = '0.0"%"';
      });
      if (bold) row.font = { bold: true };
    };
    for (const r of t.rows) put(r);
    if (t.total) put(t.total, true);
    if (t.note) { ws.addRow([]); ws.addRow([t.note]).font = { italic: true, color: { argb: "FF6B7280" } }; }
    t.columns.forEach((c, ci) => { ws.getColumn(ci + 1).width = c.type === "text" ? Math.min(42, Math.max(14, c.label.length + 4, ...t.rows.map((r) => String(r[c.key] ?? "").length + 2))) : 18; });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(doc: ReportDoc, businessName: string): Promise<Buffer> {
  const wide = doc.tables.some((t) => t.columns.length > 5);
  const pdf = new PDFDocument({ size: "A4", layout: wide ? "landscape" : "portrait", margin: 36, bufferPages: true, info: { Title: `${doc.title} - ${businessName}`, Author: "KasiVO" } });
  const chunks: Buffer[] = [];
  pdf.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => pdf.on("end", () => res(Buffer.concat(chunks))));
  const left = pdf.page.margins.left;
  const width = pdf.page.width - left - pdf.page.margins.right;
  const bottom = () => pdf.page.height - pdf.page.margins.bottom - 20;

  pdf.font("Helvetica-Bold").fontSize(15).fillColor("#111827").text(businessName);
  pdf.font("Helvetica-Bold").fontSize(12).text(doc.title);
  pdf.font("Helvetica").fontSize(9).fillColor("#6B7280").text(`${doc.outletLabel} · ${doc.period}`);
  pdf.moveDown(0.8);

  if (doc.kpis.length) {
    const w = width / doc.kpis.length;
    const y = pdf.y;
    doc.kpis.forEach((k, i) => {
      pdf.font("Helvetica").fontSize(8).fillColor("#6B7280").text(k.label, left + i * w, y, { width: w - 8 });
      pdf.font("Helvetica-Bold").fontSize(12).fillColor("#111827").text(k.type === "money" ? formatRupiah(k.value) : k.value, left + i * w, y + 12, { width: w - 8 });
    });
    pdf.y = y + 36;
    pdf.x = left;
  }

  for (const t of doc.tables) {
    if (pdf.y > bottom() - 60) pdf.addPage();
    pdf.font("Helvetica-Bold").fontSize(11).fillColor("#111827").text(t.title, left, pdf.y + 6);
    pdf.moveDown(0.4);
    const weights = t.columns.map((c) => (c.type === "text" ? (c.key === "name" || c.key === "label" ? 3 : 1.6) : 1.3));
    const sumW = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / sumW) * width);
    const drawRow = (cells: string[], opts: { header?: boolean; bold?: boolean }) => {
      pdf.font(opts.header || opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
      const h = Math.max(...cells.map((c, i) => pdf.heightOfString(c, { width: widths[i] - 6 }))) + 6;
      if (pdf.y + h > bottom()) {
        pdf.addPage();
        if (!opts.header) drawHeader();
        pdf.font(opts.header || opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
      }
      const y = pdf.y;
      if (opts.header) pdf.rect(left, y, width, h).fill("#111827");
      else if (opts.bold) pdf.rect(left, y, width, h).fill("#F3F4F6");
      let x = left;
      cells.forEach((c, i) => {
        const right = t.columns[i].type !== "text";
        pdf.fillColor(opts.header ? "#FFFFFF" : c.startsWith("-Rp") ? "#B91C1C" : "#111827")
          .text(c, x + 3, y + 3, { width: widths[i] - 6, align: right ? "right" : "left" });
        x += widths[i];
      });
      pdf.y = y + h;
      pdf.moveTo(left, pdf.y).lineTo(left + width, pdf.y).lineWidth(0.3).strokeColor("#E5E7EB").stroke();
    };
    const drawHeader = () => drawRow(t.columns.map((c) => c.label), { header: true });
    drawHeader();
    if (t.rows.length === 0) drawRow(t.columns.map((_, i) => (i === 0 ? "Belum ada data di periode ini." : "")), {});
    for (const r of t.rows) drawRow(t.columns.map((c) => text(c, r[c.key])), { bold: t.title === "Laba rugi" && ["Penjualan bersih", "Pendapatan", "Laba kotor", "Laba bersih"].includes(String(r.label)) });
    if (t.total) drawRow(t.columns.map((c) => (t.total![c.key] != null ? text(c, t.total![c.key]) : "")), { bold: true });
    if (t.note) pdf.font("Helvetica-Oblique").fontSize(7.5).fillColor("#6B7280").text(t.note, left, pdf.y + 4, { width });
    pdf.moveDown(1);
  }

  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    // Writing inside the bottom margin would start a new page; lift the margin while drawing the footer.
    const bottomMargin = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;
    pdf.font("Helvetica").fontSize(7).fillColor("#9CA3AF").text(`KasiVO · Smart Cashier, Smarter Business · Halaman ${i + 1} dari ${range.count}`, left, pdf.page.height - bottomMargin + 8, { width, align: "center", lineBreak: false });
    pdf.page.margins.bottom = bottomMargin;
  }
  pdf.end();
  return done;
}
