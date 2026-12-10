import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Previous/next links that keep the current filters. */
export function Pager({ page, pages, params }: { page: number; pages: number; params: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p));
    return `?${q}`;
  };
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <span className="text-muted-foreground">Halaman {page} dari {pages}</span>
      <Button variant="outline" size="sm" asChild>
        <Link href={href(page - 1)} aria-disabled={page <= 1} className={page <= 1 ? "pointer-events-none opacity-50" : ""}>Sebelumnya</Link>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <Link href={href(page + 1)} aria-disabled={page >= pages} className={page >= pages ? "pointer-events-none opacity-50" : ""}>Berikutnya</Link>
      </Button>
    </div>
  );
}
