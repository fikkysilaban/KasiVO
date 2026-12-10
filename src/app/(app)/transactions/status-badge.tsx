import { Badge } from "@/components/ui/badge";
import type { SaleStatus } from "@/generated/prisma/client";

const LABEL: Record<SaleStatus, string> = { OPEN: "Ditahan", COMPLETED: "Lunas", VOIDED: "Dibatalkan", PARTIALLY_REFUNDED: "Refund sebagian", REFUNDED: "Dikembalikan" };
const VARIANT = { OPEN: "secondary", COMPLETED: "success", VOIDED: "destructive", PARTIALLY_REFUNDED: "warning", REFUNDED: "outline" } as const;

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  return <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>;
}
