"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { AdminFrame } from "@/app/admin/AdminFrame";
import { cn } from "@/lib/utils";

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  conversationId: string | null;
  announcementId: string | null;
  readAt: string | null;
};

export function CommsFrame({
  title,
  subtitle,
  backHref,
  fill = false,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  fill?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [role, setRole] = useState("");
  const [canManageDepartments, setCanManageDepartments] = useState(false);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [notes, setNotes] = useState<NotificationRow[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function loadAccess() {
      const [me, departments] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/communications/departments"),
      ]);
      if (cancelled) {
        return;
      }
      if (me.ok) {
        const data = (await me.json()) as { user?: { role?: string } };
        const nextRole = data.user?.role ?? "";
        setRole(nextRole);
        if (nextRole === "ADMIN") {
          setCanManageDepartments(true);
        }
      }
      if (departments.ok) {
        const data = (await departments.json()) as { departments?: { myRole: string | null }[] };
        if (data.departments?.some((department) => department.myRole === "MANAGER")) {
          setCanManageDepartments(true);
        }
      }
    }

    void loadAccess();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadCount() {
      const response = await fetch("/api/communications/notifications/unread-count");
      if (!response.ok || cancelled) {
        return;
      }
      const data = (await response.json()) as { count: number };
      setCount(data.count);
    }

    void loadCount();
    const timer = window.setInterval(() => void loadCount(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  async function openBell() {
    const next = !open;
    setOpen(next);
    if (!next) {
      return;
    }
    const response = await fetch("/api/communications/notifications");
    if (response.ok) {
      const data = (await response.json()) as { notifications: NotificationRow[] };
      setNotes(data.notifications);
    }
  }

  async function openNote(note: NotificationRow) {
    await fetch(`/api/communications/notifications/${note.id}/read`, { method: "PATCH" });
    setOpen(false);
    if (note.conversationId) {
      router.push(`/admin/communications/c/${note.conversationId}`);
    } else if (note.announcementId) {
      router.push(`/admin/communications/notices/${note.announcementId}`);
    }
  }

  const tabs = [
    { href: "/admin/communications", label: "Messages", active: pathname === "/admin/communications" || pathname.startsWith("/admin/communications/c/") },
    { href: "/admin/communications/notices", label: "Notices", active: pathname.startsWith("/admin/communications/notices") },
    ...(canManageDepartments || role === "ADMIN"
      ? [{ href: "/admin/communications/departments", label: "Departments", active: pathname.startsWith("/admin/communications/departments") }]
      : []),
  ];

  return (
    <AdminFrame
      actions={
        <div className="flex items-center gap-2">
          {backHref ? (
            <Link className="rounded-full px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted" href={backHref}>
              Back
            </Link>
          ) : null}
          {tabs.map((tab) => (
            <Link
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted",
                tab.active && "bg-primary text-primary-foreground hover:bg-primary",
              )}
              href={tab.href}
              key={tab.href}
            >
              {tab.label}
            </Link>
          ))}
          <div className="relative">
            <button
              aria-label="Notices and messages"
              className="relative inline-flex size-9 items-center justify-center rounded-lg hover:bg-muted"
              onClick={() => void openBell()}
              type="button"
            >
              <Bell className="size-4" />
              {count > 0 ? (
                <span className="absolute top-1 right-1 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
                  {count > 9 ? "9+" : count}
                </span>
              ) : null}
            </button>
            {open ? (
              <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-lg">
                <div className="flex items-center justify-between px-2 py-1">
                  <p className="text-xs font-semibold">Notifications</p>
                  <button
                    className="text-xs text-primary"
                    onClick={() => void fetch("/api/communications/notifications/read-all", { method: "POST" }).then(() => setCount(0))}
                    type="button"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {notes.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">Nothing new.</p> : null}
                  {notes.map((note) => (
                    <button
                      className={cn("block w-full rounded-xl px-2 py-2 text-left hover:bg-muted", !note.readAt && "bg-accent")}
                      key={note.id}
                      onClick={() => void openNote(note)}
                      type="button"
                    >
                      <span className="block text-sm font-medium">{note.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{note.body}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      }
      fill={fill}
      kicker={subtitle || "Company messages"}
      title={title}
    >
      {children}
    </AdminFrame>
  );
}
