import { Badge } from "@/components/ui/badge";
import { TRANSFER_STATUS_LABELS } from "@/modules/transfers/schemas";

const VARIANT = { SENT: "warning", RECEIVED: "success", CANCELLED: "secondary" } as const;

export function TransferStatusBadge({ status }: { status: keyof typeof TRANSFER_STATUS_LABELS }) {
  return <Badge variant={VARIANT[status]}>{TRANSFER_STATUS_LABELS[status]}</Badge>;
}
