"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AttachmentLink } from "@/components/communications/attachment-link";
import { MarkdownBody } from "@/components/communications/markdown";
import { CommsFrame } from "@/components/communications/comms-frame";

type Notice = {
  id: string;
  title: string;
  body: string;
  status: string;
  priority: string;
  version: number;
  requireAck: boolean;
  read: boolean;
  acknowledged: boolean;
  authorId: string | null;
  category: { name: string };
  attachments: { id: string; fileName: string }[];
};

export function NoticeView({ noticeId }: { noticeId: string }) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [me, setMe] = useState<{ userId: string; role: string } | null>(null);
  const [stats, setStats] = useState<string>("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch(`/api/communications/announcements/${noticeId}`);
    if (response.status === 401) {
      router.push("/login");
      return;
    }
    if (!response.ok) {
      setError("This notice is not available.");
      return;
    }
    const data = (await response.json()) as { announcement: Notice };
    setNotice(data.announcement);
    if (data.announcement.status === "PUBLISHED") {
      await fetch(`/api/communications/announcements/${noticeId}/read`, { method: "POST" });
    }
  }

  useEffect(() => {
    void load();
    void fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: { userId: string; role: string } } | null) => setMe(data?.user ?? null));
    // load is recreated each render; the notice id is the dependency that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeId]);

  async function acknowledge() {
    await fetch(`/api/communications/announcements/${noticeId}/acknowledge`, { method: "POST" });
    await load();
  }

  async function withdraw() {
    await fetch(`/api/communications/announcements/${noticeId}`, { method: "DELETE" });
    router.push("/admin/communications/notices");
  }

  async function showStats() {
    const response = await fetch(`/api/communications/announcements/${noticeId}/statistics`);
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as { audienceCount: number; reads: number; acknowledgements: number; version: number };
    setStats(`Version ${data.version}: ${data.reads} of ${data.audienceCount} read, ${data.acknowledgements} acknowledged.`);
  }

  const canEdit = notice && me && (me.role === "ADMIN" || me.userId === notice.authorId);

  return (
    <CommsFrame backHref="/admin/communications/notices" title={notice?.title || "Notice"}>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {notice ? (
        <article className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            {notice.category.name} · {notice.status} · {notice.priority} · v{notice.version}
          </p>
          <div className="prose mt-3 max-w-none text-sm">
            <MarkdownBody text={notice.body} />
          </div>
          <div className="mt-3 space-y-1">
            {notice.attachments?.map((file) => (
              <AttachmentLink
                fileName={file.fileName}
                href={`/api/communications/announcement-attachments/${file.id}`}
                key={file.id}
              />
            ))}
          </div>
          {notice.requireAck && notice.status === "PUBLISHED" ? (
            <button className="mt-4 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" disabled={notice.acknowledged} onClick={() => void acknowledge()} type="button">
              {notice.acknowledged ? "Acknowledged" : "Acknowledge"}
            </button>
          ) : null}
          {canEdit ? (
            <div className="mt-4 flex gap-3 text-sm">
              <Link className="text-primary" href={`/admin/communications/notices/${notice.id}/edit`}>
                Edit
              </Link>
              <button className="text-primary" onClick={() => void withdraw()} type="button">
                Withdraw
              </button>
              <button className="text-primary" onClick={() => void showStats()} type="button">
                Statistics
              </button>
            </div>
          ) : null}
          {stats ? <p className="mt-2 text-sm text-muted-foreground">{stats}</p> : null}
        </article>
      ) : null}
    </CommsFrame>
  );
}
