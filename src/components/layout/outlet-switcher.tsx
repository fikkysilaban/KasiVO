"use client";
import { useTransition } from "react";
import { CheckIcon, ChevronsUpDownIcon, StoreIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchOutletAction } from "@/modules/settings/actions";

type Outlet = { id: string; name: string };

export function OutletSwitcher({ outlets, activeId }: { outlets: Outlet[]; activeId: string }) {
  const [pending, start] = useTransition();
  const active = outlets.find((o) => o.id === activeId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-56 justify-between gap-2" disabled={pending}>
          <StoreIcon className="text-muted-foreground" />
          <span className="truncate">{active?.name ?? "Pilih outlet"}</span>
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Outlet</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {outlets.map((o) => (
          <DropdownMenuItem key={o.id} onSelect={() => start(() => switchOutletAction(o.id))}>
            <span className="flex-1 truncate">{o.name}</span>
            {o.id === activeId && <CheckIcon />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
