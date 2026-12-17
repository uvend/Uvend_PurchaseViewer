"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CommsFrame } from "@/components/communications/comms-frame";
import { SitePending } from "@/components/site-loading";
import { cn } from "@/lib/utils";

type Notice = {
  id: string;
  title: string;
  status: string;
  priority: string;
  requireAck: boolean;
  read: boolean;
  acknowledged: boolean;
  category: { id: string; name: string };
  publishAt: string | null;
};

export function NoticeBoard() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (categoryId) params.set("categoryId", categoryId);
    if (departmentId) params.set("departmentId", departmentId);
    void fetch(`/api/communications/announcements?${params.toString()}`)
      .then((response) => (response.ok ? response.json() : { announcements: [] }))
      .then((data: { announcements: Notice[] }) => {
        setNotices(data.announcements);
        setReady(true);
      });
  }, [categoryId, departmentId, q]);

  useEffect(() => {
    void fetch("/api/communications/categories")
      .then((response) => (response.ok ? response.json() : { categories: [] }))
      .then((data: { categories: { id: string; name: string }[] }) => setCategories(data.categories));
    void fetch("/api/communications/departments")
      .then((response) => (response.ok ? response.json() : { departments: [] }))
      .then((data: { departments: { id: string; name: string }[] }) => setDepartments(data.departments));
  }, []);

  const urgent = notices.filter((notice) => notice.priority === "URGENT" && notice.status === "PUBLISHED");
  const rest = notices.filter((notice) => !urgent.includes(notice));

  return (
    <CommsFrame subtitle="Company notice board" title="Notices">
      <SitePending pending={!ready} />
      <div className="flex flex-wrap items-center gap-2">
        <input className="min-w-40 flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setQ(event.target.value)} placeholder="Search notices" value={q} />
        <select className="rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setCategoryId(event.target.value)} value={categoryId}>
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select className="rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setDepartmentId(event.target.value)} value={departmentId}>
          <option value="">All departments</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
        <Link className="rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" href="/admin/communications/notices/new">
          New notice
        </Link>
      </div>
      {urgent.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Urgent</h2>
          {urgent.map((notice) => (
            <NoticeCard key={notice.id} notice={notice} />
          ))}
        </section>
      ) : null}
      <section className="space-y-2">
        {rest.map((notice) => (
          <NoticeCard key={notice.id} notice={notice} />
        ))}
        {notices.length === 0 ? <p className="text-sm text-muted-foreground">No notices for you yet.</p> : null}
      </section>
    </CommsFrame>
  );
}

function NoticeCard({ notice }: { notice: Notice }) {
  return (
    <Link className={cn("block rounded-2xl border border-border bg-card p-3", notice.priority === "URGENT" && "border-l-4 border-l-red-500")} href={`/admin/communications/notices/${notice.id}`}>
      <span className="flex items-center justify-between gap-2">
        <span className="font-semibold">{notice.title}</span>
        {!notice.read && notice.status === "PUBLISHED" ? <span className="text-xs text-primary">Unread</span> : null}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">
        {notice.category.name} · {notice.status}
        {notice.requireAck ? (notice.acknowledged ? " · Acknowledged" : " · Needs acknowledgement") : ""}
      </span>
    </Link>
  );
}
