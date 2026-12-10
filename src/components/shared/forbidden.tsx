import { ShieldXIcon } from "lucide-react";
import { EmptyState } from "./empty-state";

export function Forbidden() {
  return (
    <EmptyState
      icon={ShieldXIcon}
      title="Anda tidak memiliki akses ke halaman ini"
      description="Hubungi Pemilik atau Admin usaha jika Anda membutuhkan akses."
      className="bg-background py-16"
    />
  );
}
