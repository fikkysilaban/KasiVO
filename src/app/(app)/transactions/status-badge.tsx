import { Badge } from "@/components/ui/badge";
import type { PaymentStatus, SaleStatus } from "@/generated/prisma/client";

const LABEL: Record<SaleStatus, string> = { OPEN: "Ditahan", COMPLETED: "Lunas", VOIDED: "Dibatalkan", PARTIALLY_REFUNDED: "Refund sebagian", REFUNDED: "Dikembalikan" };
const VARIANT = { OPEN: "secondary", COMPLETED: "success", VOIDED: "destructive", PARTIALLY_REFUNDED: "warning", REFUNDED: "outline" } as const;

/** TRX-03: Lunas, Sebagian, Belum dibayar, Dibatalkan, Dikembalikan. */
export function SaleStatusBadge({ status, paymentStatus }: { status: SaleStatus; paymentStatus?: PaymentStatus }) {
  if (status === "COMPLETED" && paymentStatus === "UNPAID") return <Badge variant="destructive">Belum dibayar</Badge>;
  if (status === "COMPLETED" && paymentStatus === "PARTIAL") return <Badge variant="warning">Sebagian</Badge>;
  return <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>;
}
