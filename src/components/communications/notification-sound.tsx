"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const SOUND = "/sounds/notification.mp3";

export function NotificationSound() {
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;

  useEffect(() => {
    const sound = new Audio(SOUND);
    sound.preload = "auto";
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
      sound.pause();
    };
  }, []);

  return null;
}
