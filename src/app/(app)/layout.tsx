import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/session";
import { Logo } from "@/components/layout/logo";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { MobileNav } from "@/components/layout/mobile-nav";
import { OutletSwitcher } from "@/components/layout/outlet-switcher";
import { UserMenu } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { NotificationBell } from "@/components/layout/notification-bell";
import { getNotifications } from "@/modules/notifications/queries";
import type { AppContext } from "@/lib/session";
import { BillingBanner } from "@/components/layout/billing-banner";

async function Notifications({ ctx }: { ctx: AppContext }) {
  return <NotificationBell notices={await getNotifications(ctx)} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  // Session, tenant and permissions are read per request, so the shell streams in.
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" aria-busy="true" />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}

async function AppShell({ children }: { children: React.ReactNode }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const permissions = [...ctx.permissions];

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="hidden w-64 shrink-0 bg-sidebar lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <div className="border-b border-sidebar-border px-5 py-4">
            <Logo inverted />
          </div>
          <div className="flex-1 overflow-y-auto">
            <SidebarNav permissions={permissions} />
          </div>
          <div className="border-t border-sidebar-border px-5 py-3 text-xs text-sidebar-muted">
            <div className="truncate font-medium text-sidebar-foreground">{ctx.tenantName}</div>
            <div>Fase 4 · Fitur Lanjutan</div>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <MobileNav permissions={permissions} />
          <OutletSwitcher outlets={ctx.outlets} activeId={ctx.activeOutletId} />
          {ctx.isDemo && <Badge variant="warning">Data Demo</Badge>}
          <div className="ml-auto flex items-center gap-1">
            <Suspense fallback={null}><Notifications ctx={ctx} /></Suspense>
            <UserMenu name={ctx.userName} email={ctx.email} roleName={ctx.roleName} />
          </div>
        </header>
        <BillingBanner billing={ctx.billing} canManage={ctx.permissions.has("billing.manage")} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
