"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { panelClass } from "@/components/admin/panel";
import { SitePending } from "@/components/site-loading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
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
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<ThemeId>("default");
  const [tone, setTone] = useState<NotificationToneId>("got-mail");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setTheme(readTheme());
    setTone(readNotificationTone());
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const response = await fetch("/api/auth/me");
      if (!response.ok) {
        if (!cancelled) {
          setReady(true);
        }
        return;
      }

      const data = (await response.json()) as {
        user?: { username: string; role: string; name?: string | null; email?: string | null; departmentLabel?: string };
      };

      if (!cancelled && data.user) {
        setAccount({
          name: data.user.name?.trim() || data.user.username,
          username: data.user.username,
          email: data.user.email?.trim() || "No email",
          role: data.user.departmentLabel || roleLabel(data.user.role),
        });
        setReady(true);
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

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setPasswordMessage("The new passwords do not match.");
      return;
    }
    setSavingPassword(true);
    setPasswordMessage("");
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Could not change the password.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password updated.");
    } catch (error) {
      setPasswordMessage(error instanceof Error ? error.message : "Could not change the password.");
    } finally {
      setSavingPassword(false);
    }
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
      <SitePending pending={!ready} />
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
              <Fact label="Username" value={account.username} />
              <Fact label="Email" value={account.email} />
              <Fact label="Role" value={account.role} />
            </dl>
          ) : (
            <p className="text-muted-foreground">Loading account...</p>
          )}
        </article>
        <article className={`${panelClass} grid h-fit gap-4 p-5 text-sm`}>
          <h2 className="text-sm font-semibold">Password</h2>
          <form className="grid gap-3" onSubmit={changePassword}>
            <div className="grid gap-1">
              <Label htmlFor="current-password">Current password</Label>
              <Input id="current-password" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" minLength={6} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input id="confirm-password" minLength={6} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} />
            </div>
            <div>
              <Button disabled={savingPassword} type="submit">
                {savingPassword ? "Saving..." : "Change password"}
              </Button>
            </div>
          </form>
          {passwordMessage ? <Notice>{passwordMessage}</Notice> : null}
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
