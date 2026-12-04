export const notificationTones = [
  { id: "got-mail", name: "You've got mail", file: "/sounds/notification.mp3" },
  { id: "announce", name: "Clear announce", file: "/sounds/announce.wav" },
  { id: "positive", name: "Positive", file: "/sounds/positive.wav" },
  { id: "click", name: "Sci-fi click", file: "/sounds/click.wav" },
  { id: "pop", name: "Message pop", file: "/sounds/message-pop.mp3" },
  { id: "dry-pop", name: "Dry pop", file: "/sounds/dry-pop.wav" },
] as const;

export type NotificationToneId = (typeof notificationTones)[number]["id"];

export const notificationToneStorageKey = "uvend-notification-tone";
export const notificationToneEvent = "uvend-notification-tone";

export function isNotificationToneId(value: string | null): value is NotificationToneId {
  return notificationTones.some((tone) => tone.id === value);
}

export function readNotificationTone(): NotificationToneId {
  if (typeof window === "undefined") {
    return "got-mail";
  }

  try {
    const stored = window.localStorage.getItem(notificationToneStorageKey);
    return isNotificationToneId(stored) ? stored : "got-mail";
  } catch {
    return "got-mail";
  }
}

export function notificationToneFile(id: NotificationToneId = readNotificationTone()) {
  return notificationTones.find((tone) => tone.id === id)?.file ?? notificationTones[0].file;
}

export function applyNotificationTone(id: NotificationToneId) {
  try {
    window.localStorage.setItem(notificationToneStorageKey, id);
  } catch {
    // The choice still applies for this page when storage is blocked.
  }
  window.dispatchEvent(new Event(notificationToneEvent));
}

export function previewNotificationTone(id: NotificationToneId) {
  const sound = new Audio(notificationToneFile(id));
  sound.currentTime = 0;
  void sound.play().catch(() => {});
}
