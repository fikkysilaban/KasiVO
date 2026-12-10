"use client";
import Link from "next/link";
import { BellIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Notice } from "@/modules/notifications/queries";

const DOT = { destructive: "bg-destructive", warning: "bg-warning", info: "bg-primary" } as const;

export function NotificationBell({ notices }: { notices: Notice[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={notices.length ? `Notifikasi (${notices.length})` : "Notifikasi"}>
          <BellIcon />
          {notices.length > 0 && (
            <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">{notices.length}</span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Notifikasi</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {notices.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">Semua aman. Tidak ada yang perlu ditindaklanjuti.</p>
        ) : notices.map((n) => (
          <DropdownMenuItem key={n.key} asChild>
            <Link href={n.href} className="flex items-start gap-2 py-2">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[n.tone])} />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{n.title}</span>
                {n.detail && <span className="text-xs text-muted-foreground">{n.detail}</span>}
              </span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
