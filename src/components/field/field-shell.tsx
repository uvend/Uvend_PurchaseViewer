"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, House, LayoutDashboard, Settings, ShoppingBag, Ticket, Wrench } from "lucide-react";
import { AdminLogoutButton } from "@/app/admin/AdminLogoutButton";
import { SitePending } from "@/components/site-loading";
import { cn } from "@/lib/utils";

const fieldNav = [
  { href: "/", label: "Home", icon: House, match: (path: string) => path === "/" },
  {
    href: "/purchase",
    label: "Buy",
    icon: ShoppingBag,
    match: (path: string) => path.startsWith("/purchase"),
  },
  {
    href: "/installations",
    label: "Jobs",
    icon: Wrench,
    match: (path: string) => path.startsWith("/installations"),
  },
  {
    href: "/tickets",
    label: "Tickets",
    icon: Ticket,
    match: (path: string) => path === "/tickets" || path.startsWith("/tickets/"),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    match: (path: string) => path === "/settings" || path.startsWith("/settings/"),
  },
];

const adminNav = {
  href: "/admin",
  label: "Admin",
  icon: LayoutDashboard,
  match: (path: string) => path.startsWith("/admin"),
};

export function FieldShell({
  title,
  subtitle,
  backHref,
  children,
  footer,
  headerExtra,
  showNav = true,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  tone?: "default" | "navy";
  showNav?: boolean;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const home = pathname === "/";
  const [officeHome, setOfficeHome] = useState("");
  const [ready, setReady] = useState(false);
  const nav = officeHome ? [...fieldNav, { ...adminNav, href: officeHome }] : fieldNav;

  useEffect(() => {
    let cancelled = false;

    async function loadRole() {
      const response = await fetch("/api/auth/me");

      if (!response.ok) {
        if (!cancelled) {
          setReady(true);
        }
        return;
      }

      const data = (await response.json()) as { user?: { modules?: string[]; home?: string } };
      const modules = data.user?.modules ?? [];
      const hasOffice = modules.some((module) => module !== "field" && module !== "settings");

      if (!cancelled) {
        setOfficeHome(hasOffice ? data.user?.home || "/admin" : "");
        setReady(true);
      }
    }

    void loadRole();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="h-dvh min-h-0 w-full bg-canvas" data-site-shell="">
      <SitePending pending={!ready} />
      <div
        className={cn(
          "mx-auto flex h-full min-h-0 w-full flex-col bg-canvas sm:border-x sm:border-border",
          wide ? "max-w-6xl" : "max-w-3xl",
        )}
      >
        <header className="relative z-20 shrink-0 overflow-hidden bg-sidebar pt-[env(safe-area-inset-top)] text-white">
          <svg className="pointer-events-none absolute top-0 right-0 h-full w-36 opacity-50" viewBox="0 0 140 80" aria-hidden>
            <path d="M40 0 C 70 20, 90 10, 140 28 L 140 0 Z" fill="var(--wave-1)" />
            <path d="M70 80 C 100 50, 120 70, 140 48 L 140 80 Z" fill="var(--wave-2)" />
          </svg>
          <div className="relative flex items-center gap-2 px-4 py-3.5">
            {backHref ? (
              <Link
                aria-label="Back"
                className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-white/10"
                href={backHref}
              >
                <ChevronLeft className="size-4" />
              </Link>
            ) : null}
            {home ? <BrandMark /> : null}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-semibold tracking-tight">{home ? "Covara Manager" : title}</h1>
              {!home && subtitle ? <p className="truncate text-sm text-slate-300">{subtitle}</p> : null}
            </div>
            <AdminLogoutButton className="text-white hover:bg-white/10 hover:text-white" icon redirectTo="/login" />
          </div>
          {headerExtra ? <div className="relative px-4 pb-3">{headerExtra}</div> : null}
        </header>

        <main className="flex min-h-0 w-full flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-6">{children}</main>

        {footer ? <div className="border-t border-border bg-card p-3">{footer}</div> : null}

        {showNav ? (
          <nav
            className={cn(
              "grid shrink-0 border-t border-border bg-card px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]",
              nav.length >= 6 ? "grid-cols-6" : nav.length >= 5 ? "grid-cols-5" : nav.length === 3 ? "grid-cols-3" : "grid-cols-4",
            )}
          >
            {nav.map((item) => {
              const active = item.match(pathname);
              const Icon = item.icon;

              return (
                <Link
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-[10px] text-muted-foreground sm:text-[11px]",
                    active && "bg-accent font-medium text-primary",
                  )}
                  href={item.href}
                  key={item.href}
                >
                  <Icon className="size-4" />
                  <span className="w-full truncate text-center">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <span className="relative size-8 shrink-0" aria-hidden>
      <span className="absolute top-0 left-0 size-4 rounded-md bg-brand" />
      <span className="absolute right-0 bottom-0 size-4 rounded-md bg-primary ring-2 ring-sidebar" />
    </span>
  );
}
