"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { PrinterIcon, Share2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ReceiptToolbar({ width, autoPrint }: { width: 58 | 80; autoPrint: boolean }) {
  const path = usePathname();
  useEffect(() => {
    if (!autoPrint) return;
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [autoPrint]);

  async function share() {
    const url = `${window.location.origin}${path}`;
    if (navigator.share) {
      await navigator.share({ title: "Struk belanja", url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
      toast.success("Tautan struk disalin");
    }
  }

  return (
    <div className="no-print mx-auto mb-4 flex max-w-md flex-wrap items-center justify-center gap-2 px-4">
      <Button size="sm" onClick={() => window.print()}><PrinterIcon /> Cetak</Button>
      <Button size="sm" variant="outline" onClick={share}><Share2Icon /> Bagikan</Button>
      <div className="flex overflow-hidden rounded-md border text-sm" role="group" aria-label="Lebar kertas">
        {[58, 80].map((w) => (
          <Link key={w} href={`${path}?w=${w}`} replace className={`px-3 py-1.5 ${width === w ? "bg-primary text-primary-foreground" : "bg-background"}`} aria-current={width === w ? "true" : undefined}>
            {w} mm
          </Link>
        ))}
      </div>
    </div>
  );
}
