import { Badge } from "@/components/ui/badge";
import type { PurchaseOrderStatus } from "@/generated/prisma/client";
import { PO_STATUS_LABELS } from "@/modules/purchasing/schemas";

const VARIANT = { DRAFT: "secondary", ORDERED: "default", PARTIALLY_RECEIVED: "warning", RECEIVED: "success", CANCELLED: "outline" } as const;

export function PoStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return <Badge variant={VARIANT[status]}>{PO_STATUS_LABELS[status]}</Badge>;
}
