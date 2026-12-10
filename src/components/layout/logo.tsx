import { cn } from "@/lib/utils";

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">
        K<span className="text-brand-accent">.</span>
      </div>
      <div className="leading-tight">
        <div className={cn("text-[15px] font-semibold tracking-tight", inverted ? "text-white" : "text-brand")}>KasiVO</div>
        <div className={cn("text-[11px]", inverted ? "text-sidebar-muted" : "text-muted-foreground")}>Kasir Virtual Online</div>
      </div>
    </div>
  );
}
