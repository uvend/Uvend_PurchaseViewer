"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { panelClass } from "@/components/admin/panel";
import { Button } from "@/components/ui/button";
import { roleLabel } from "@/lib/format";
import {
  applyNotificationTone,
  notificationTones,
  previewNotificationTone,
  readNotificationTone,
  type NotificationToneId,
} from "@/lib/notification-tone";
import { applyTheme, readTheme, themes, type ThemeId } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Account = {
  name: string;
  username: string;
  email: string;
  role: string;
};

export function SettingsPanels() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [theme, setTheme] = useState<ThemeId>("default");
  const [tone, setTone] = useState<NotificationToneId>("got-mail");

  useEffect(() => {
    setTheme(readTheme());
    setTone(readNotificationTone());
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const response = await fetch("/api/auth/me");
      if (!response.ok) {
        return;
      }

      const data = (await response.json()) as {
        user?: { username: string; role: string; name?: string | null; email?: string | null };
      };

      if (!cancelled && data.user) {
        setAccount({
          name: data.user.name?.trim() || data.user.username,
          username: data.user.username,
          email: data.user.email?.trim() || "No email",
          role: roleLabel(data.user.role),
        });
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  function chooseTheme(next: ThemeId) {
    applyTheme(next);
    setTheme(next);
  }

  function chooseTone(next: NotificationToneId) {
    applyNotificationTone(next);
    setTone(next);
    previewNotificationTone(next);
  }

  return (
    <>
      <section className={`${panelClass} grid gap-4 p-5`}>
        <div>
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="text-xs text-muted-foreground">The choice stays on this browser.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Appearance">
          {themes.map((option) => {
            const selected = theme === option.id;
            return (
              <button
                aria-checked={selected}
                className={cn(
                  "grid gap-3 rounded-2xl border bg-card p-3 text-left transition-colors hover:bg-accent",
                  selected ? "border-primary ring-2 ring-primary" : "border-border",
                )}
                key={option.id}
                onClick={() => chooseTheme(option.id)}
                role="radio"
                type="button"
              >
                <span className="flex h-16 overflow-hidden rounded-lg border border-black/10">
                  <span className="w-6" style={{ background: option.sidebar }} />
                  <span className="flex flex-1 flex-col justify-center gap-1.5 px-2" style={{ background: option.canvas }}>
                    <span className="h-2 w-10 rounded-full" style={{ background: option.accent }} />
                    <span className="h-2 w-16 rounded-full bg-black/10" />
                  </span>
                </span>
                <span>
                  <span className="block text-sm font-semibold">{option.name}</span>
                  <span className="block text-xs text-muted-foreground">{selected ? "In use" : option.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={`${panelClass} grid gap-3 p-5`}>
        <div>
          <h2 className="text-sm font-semibold">Notification tone</h2>
          <p className="text-xs text-muted-foreground">Plays when a new message arrives. The choice stays on this browser.</p>
        </div>
        <div className="grid gap-2" role="radiogroup" aria-label="Notification tone">
          {notificationTones.map((option) => {
            const selected = tone === option.id;
            return (
              <div
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2",
                  selected ? "border-primary ring-2 ring-primary" : "border-border",
                )}
                key={option.id}
              >
                <button
                  aria-checked={selected}
                  className="min-w-0 flex-1 py-1 text-left"
                  onClick={() => chooseTone(option.id)}
                  role="radio"
                  type="button"
                >
                  <span className="block text-sm font-medium">{option.name}</span>
                  <span className="block text-xs text-muted-foreground">{selected ? "In use" : "Tap to use this tone"}</span>
                </button>
                <Button
                  onClick={() => previewNotificationTone(option.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Play
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className={`${panelClass} grid gap-3 p-5 text-sm`}>
          <h2 className="text-sm font-semibold">Account</h2>
          {account ? (
            <dl className="grid gap-3">
              <Fact label="Name" value={account.name} />
              <Fact label="Username" value={`@${account.username}`} />
              <Fact label="Email" value={account.email} />
              <Fact label="Role" value={account.role} />
            </dl>
          ) : (
            <p className="text-muted-foreground">Loading account...</p>
          )}
        </article>
        <article className={`${panelClass} grid h-fit gap-4 p-5 text-sm`}>
          <h2 className="text-sm font-semibold">Session</h2>
          <p className="text-muted-foreground">Sign out on this browser.</p>
          <div>
            <Button onClick={logout} type="button">
              Log out
            </Button>
          </div>
        </article>
      </section>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
