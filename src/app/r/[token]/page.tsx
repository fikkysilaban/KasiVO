import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getReceiptByToken } from "@/modules/receipts/queries";
import { Receipt } from "@/components/receipt/receipt";
import { ReceiptToolbar } from "@/components/receipt/receipt-toolbar";

export const metadata: Metadata = { title: "Struk", robots: { index: false, follow: false } };

async function PublicReceipt({ params, searchParams }: PageProps<"/r/[token]">) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const sale = await getReceiptByToken(token);
  if (!sale) notFound();
  const width = sp.w === "58" ? 58 : 80;
  return (
    <div className="min-h-dvh bg-muted py-6 print:bg-white print:py-0">
      <ReceiptToolbar width={width} autoPrint={sp.print === "1"} />
      <div className="shadow-sm print:shadow-none" style={{ width: "fit-content", margin: "0 auto" }}>
        <Receipt sale={sale} width={width} />
      </div>
    </div>
  );
}

export default function Page(props: PageProps<"/r/[token]">) {
  return (
    <Suspense>
      <PublicReceipt {...props} />
    </Suspense>
  );
}
