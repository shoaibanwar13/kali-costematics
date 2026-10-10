import { jsPDF } from "jspdf";

import { money, parseApiDate } from "./adminApi";

export type PosReceipt = {
  number: string;
  branch_name: string;
  branch_address: string | null;
  cashier_id?: number;
  payment_method: string;
  payment_reference: string | null;
  subtotal: number;
  discount: number;
  total: number;
  tendered: number;
  change: number;
  created_at: string;
  items: { product_name: string; variant_name: string; quantity: number; line_total: number }[];
};

const INK = [30, 18, 25] as const;
const PLUM = [65, 21, 47] as const;
const ROSE = [218, 42, 92] as const;
const MUTED = [110, 93, 100] as const;
const PALE = [251, 244, 244] as const;
const paymentName = (method: string) => method === "card_terminal" ? "Card terminal" : method === "transfer" ? "Bank transfer" : "Cash";

export function createPosReceiptPdf(receipt: PosReceipt): jsPDF {
  const pdf = new jsPDF({ unit: "mm", format: "a5", compress: true });
  const width = 148;
  const margin = 15;
  let y = 0;

  const footer = () => {
    pdf.setDrawColor(...ROSE); pdf.setLineWidth(0.5); pdf.line(margin, 189, width - margin, 189);
    pdf.setTextColor(...PLUM); pdf.setFont("times", "italic"); pdf.setFontSize(11);
    pdf.text("Beauty, on your own terms.", margin, 196);
    pdf.setTextColor(...MUTED); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
    pdf.text("KALICOSMETIC.COM  -  THANK YOU FOR CHOOSING KALI", margin, 202);
  };
  const heading = (continued = false) => {
    pdf.setFillColor(...PLUM); pdf.rect(0, 0, width, 41, "F");
    pdf.setFillColor(...ROSE); pdf.rect(0, 40, width, 1.5, "F");
    pdf.setTextColor(255, 255, 255); pdf.setFont("times", "normal"); pdf.setFontSize(32);
    pdf.text("KALI", margin, 22);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
    pdf.text("C O S M E T I C S", margin + 1, 28);
    pdf.setFontSize(8); pdf.text(continued ? "COUNTER RECEIPT - CONTINUED" : "COUNTER RECEIPT", width - margin, 23, { align: "right" });
    pdf.setTextColor(...INK); pdf.setFont("times", "normal"); pdf.setFontSize(18);
    pdf.text(continued ? "More of your selection" : "Thank you for being you.", margin, 53);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(...MUTED);
    pdf.text(receipt.number, margin, 61);
    pdf.text(parseApiDate(receipt.created_at).toLocaleString(), width - margin, 61, { align: "right" });
    y = 68;
  };

  heading();
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(...INK);
  pdf.text(receipt.branch_name, margin, y);
  if (receipt.branch_address) {
    const addressLines = pdf.splitTextToSize(receipt.branch_address, width - margin * 2);
    y += 5;
    pdf.text(addressLines, margin, y);
    y += (addressLines.length - 1) * 4;
  }
  y += 10;
  pdf.setDrawColor(215, 202, 206); pdf.line(margin, y, width - margin, y);
  y += 8;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
  pdf.text("YOUR SELECTION", margin, y);
  pdf.text("AMOUNT", width - margin, y, { align: "right" });
  y += 6;

  for (const item of receipt.items) {
    const name = pdf.splitTextToSize(`${item.product_name} - ${item.variant_name}`, 88);
    const height = Math.max(11, 5 + name.length * 4);
    if (y + height > 170) {
      footer(); pdf.addPage(); heading(true);
    }
    pdf.setFillColor(...PALE); pdf.rect(margin, y - 4, width - margin * 2, height, "F");
    pdf.setTextColor(...INK); pdf.setFont("helvetica", "normal"); pdf.setFontSize(9);
    pdf.text(name, margin + 3, y + 1);
    pdf.setTextColor(...MUTED); pdf.setFontSize(8);
    pdf.text(`Qty ${item.quantity}`, margin + 3, y + 1 + name.length * 4);
    pdf.setTextColor(...INK); pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
    pdf.text(money(item.line_total), width - margin - 3, y + 1, { align: "right" });
    y += height + 2;
  }

  const totalsHeight = 3 + 6 + (receipt.discount ? 6 : 0) + 9 + 6 + (receipt.payment_method === "cash" ? 6 : 0) + (receipt.payment_reference ? 12 : 0);
  if (y + totalsHeight > 188) { footer(); pdf.addPage(); heading(true); }
  y += 3;
  pdf.setDrawColor(...ROSE); pdf.line(margin, y, width - margin, y);
  const row = (label: string, value: string, strong = false) => {
    y += strong ? 9 : 6;
    pdf.setFont("helvetica", strong ? "bold" : "normal"); pdf.setFontSize(strong ? 12 : 9);
    if (strong) pdf.setTextColor(...PLUM);
    else pdf.setTextColor(...MUTED);
    pdf.text(label, margin, y);
    pdf.text(value, width - margin, y, { align: "right" });
  };
  row("Subtotal", money(receipt.subtotal));
  if (receipt.discount) row("Discount", `-${money(receipt.discount)}`);
  row("Total paid", money(receipt.total), true);
  row(paymentName(receipt.payment_method) + " received", money(receipt.tendered));
  if (receipt.payment_method === "cash") row("Change", money(receipt.change));
  if (receipt.payment_reference) {
    y += 6;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(...MUTED);
    pdf.text(pdf.splitTextToSize(`Payment reference: ${receipt.payment_reference}`, width - margin * 2), margin, y);
  }
  footer();
  return pdf;
}

export function printPosReceipt(receipt: PosReceipt) {
  const pdf = createPosReceiptPdf(receipt);
  pdf.autoPrint();
  const url = URL.createObjectURL(pdf.output("blob"));
  const opened = window.open(url, "_blank");
  if (!opened) downloadPosReceipt(receipt);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadPosReceipt(receipt: PosReceipt) {
  const url = URL.createObjectURL(createPosReceiptPdf(receipt).output("blob"));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${receipt.number}.pdf`;
  document.body.appendChild(anchor);
  anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function sharePosReceipt(receipt: PosReceipt) {
  const file = new File([createPosReceiptPdf(receipt).output("blob")], `${receipt.number}.pdf`, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ title: `Kali receipt ${receipt.number}`, files: [file] }); return; }
    catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
  }
  downloadPosReceipt(receipt);
  window.alert("Branded receipt PDF downloaded. You can share it from your files.");
}
