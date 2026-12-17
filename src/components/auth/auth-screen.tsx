"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { pathAllowed, type AccessModule } from "@/lib/access";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";

export function AuthScreen() {
  return (
    <Suspense fallback={<main className="min-h-svh bg-muted/50" />}>
      <AuthForm />
    </Suspense>
  );
}

function AuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const next = searchParams.get("next");

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (!response.ok) {
        throw new Error("Invalid login");
      }

      const data = (await response.json()) as { user?: { home?: string; modules?: AccessModule[] } };
      const modules = data.user?.modules ?? [];
      const home = data.user?.home || "/";
      const destination = next?.startsWith("/") && !next.startsWith("//") && pathAllowed(next, modules) ? next : home;
      router.replace(destination);
      router.refresh();
    } catch {
      setMessage("Invalid username or password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-svh place-items-center bg-muted/50 px-4 py-10" data-site-shell="">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Covara Manager</CardTitle>
          <CardDescription>Communication, operations, vending, accounting, reporting, and analytics.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form className="grid gap-4" onSubmit={login}>
            <div className="grid gap-2">
              <Label htmlFor="username">Username</Label>
              <p className="text-xs text-muted-foreground">Include the department, such as steve@accounts.</p>
              <Input
                autoComplete="username"
                id="username"
                onChange={(event) => setUsername(event.target.value)}
                required
                value={username}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                autoComplete="current-password"
                id="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </div>
            <Button className="w-full" disabled={loading} size="lg" type="submit">
              {loading ? "Checking..." : "Continue"}
            </Button>
          </form>

          {message ? <Notice>{message}</Notice> : null}
        </CardContent>
      </Card>
    </main>
  );
}
