"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { notificationToneEvent, notificationToneFile } from "@/lib/notification-tone";

export function NotificationSound() {
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;

  useEffect(() => {
    const sound = new Audio(notificationToneFile());
    sound.preload = "auto";
    const useSelectedTone = () => {
      sound.src = notificationToneFile();
      sound.load();
    };
    window.addEventListener(notificationToneEvent, useSelectedTone);
    let previous: number | null = null;
    let cancelled = false;

    const unlock = () => {
      const volume = sound.volume;
      sound.volume = 0;
      void sound
        .play()
        .then(() => {
          sound.pause();
          sound.currentTime = 0;
          sound.volume = volume;
        })
        .catch(() => {
          sound.volume = volume;
        });
    };

    window.addEventListener("pointerdown", unlock, { once: true });

    async function look() {
      if (cancelled || path.current.startsWith("/login")) {
        return;
      }

      const response = await fetch("/api/communications/notifications/unread-count");
      if (!response.ok || cancelled) {
        return;
      }

      const data = (await response.json()) as { count: number };
      if (previous != null && data.count > previous) {
        sound.currentTime = 0;
        void sound.play().catch(() => {});
      }
      previous = data.count;
    }

    void look();
    const timer = window.setInterval(() => void look(), 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener(notificationToneEvent, useSelectedTone);
      sound.pause();
    };
  }, []);

  return null;
}
