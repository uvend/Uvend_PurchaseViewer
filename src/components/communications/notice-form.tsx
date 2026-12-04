"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CommsFrame } from "@/components/communications/comms-frame";

type Person = { id: string; name: string | null; username: string | null };

async function readFile(file: File) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return {
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    base64: dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl,
  };
}

export function NoticeForm({ noticeId }: { noticeId?: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "URGENT">("NORMAL");
  const [requireAck, setRequireAck] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [company, setCompany] = useState(true);
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/communications/categories")
      .then((response) => (response.ok ? response.json() : { categories: [] }))
      .then((data: { categories: { id: string; name: string }[] }) => {
        setCategories(data.categories);
        if (!categoryId && data.categories[0]) {
          setCategoryId(data.categories[0].id);
        }
      });
    void fetch("/api/communications/departments")
      .then((response) => (response.ok ? response.json() : { departments: [] }))
      .then((data: { departments: { id: string; name: string }[] }) => setDepartments(data.departments));
  }, [categoryId]);

  useEffect(() => {
    if (!noticeId) {
      return;
    }
    void fetch(`/api/communications/announcements/${noticeId}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { announcement?: { title: string; body: string; categoryId: string; priority: "NORMAL" | "URGENT"; requireAck: boolean; expiresAt: string | null; audiences: { kind: string; departmentId: string | null; userId: string | null }[] } } | null) => {
        if (!data?.announcement) {
          return;
        }
        const notice = data.announcement;
        setTitle(notice.title);
        setBody(notice.body);
        setCategoryId(notice.categoryId);
        setPriority(notice.priority);
        setRequireAck(notice.requireAck);
        setExpiresAt(notice.expiresAt ? notice.expiresAt.slice(0, 16) : "");
        setCompany(notice.audiences.some((audience) => audience.kind === "COMPANY"));
        setDepartmentIds(notice.audiences.flatMap((audience) => (audience.departmentId ? [audience.departmentId] : [])));
        setUserIds(notice.audiences.flatMap((audience) => (audience.userId ? [audience.userId] : [])));
      });
  }, [noticeId]);

  useEffect(() => {
    if (!peopleQuery.trim()) {
      setPeople([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/communications/people?q=${encodeURIComponent(peopleQuery)}`)
        .then((response) => (response.ok ? response.json() : { people: [] }))
        .then((data: { people: Person[] }) => setPeople(data.people));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [peopleQuery]);

  async function save(publish: boolean) {
    setError("");
    const audience = { company, departmentIds, userIds };
    const attachment = file ? await readFile(file) : undefined;
    const payload = {
      title,
      body,
      categoryId,
      priority,
      requireAck,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      audience,
      ...(noticeId ? {} : { publish, attachment }),
    };
    const response = await fetch(noticeId ? `/api/communications/announcements/${noticeId}` : "/api/communications/announcements", {
      method: noticeId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { announcement?: { id: string }; error?: string };
    if (!response.ok || !data.announcement) {
      setError(data.error || "Could not save the notice.");
      return;
    }
    if (noticeId && publish) {
      const published = await fetch(`/api/communications/announcements/${noticeId}/publish`, { method: "POST" });
      if (!published.ok) {
        const publishedData = (await published.json()) as { error?: string };
        setError(publishedData.error || "Saved, but it did not publish.");
        return;
      }
    }
    router.push(`/admin/communications/notices/${data.announcement.id}`);
  }

  return (
    <CommsFrame backHref="/admin/communications/notices" title={noticeId ? "Edit notice" : "New notice"}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save(true);
        }}
      >
        <input className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setTitle(event.target.value)} placeholder="Title" value={title} />
        <textarea className="min-h-40 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setBody(event.target.value)} placeholder="Write the notice in markdown" value={body} />
        <div className="grid gap-2 sm:grid-cols-2">
          <select className="rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setCategoryId(event.target.value)} value={categoryId}>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select className="rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setPriority(event.target.value === "URGENT" ? "URGENT" : "NORMAL")} value={priority}>
            <option value="NORMAL">Normal</option>
            <option value="URGENT">Urgent</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input checked={company} onChange={(event) => setCompany(event.target.checked)} type="checkbox" />
          Whole company
        </label>
        <div className="flex flex-wrap gap-2">
          {departments.map((department) => (
            <label className="flex items-center gap-1 rounded-full border border-border px-2 py-1 text-xs" key={department.id}>
              <input
                checked={departmentIds.includes(department.id)}
                onChange={(event) =>
                  setDepartmentIds((current) => (event.target.checked ? [...current, department.id] : current.filter((id) => id !== department.id)))
                }
                type="checkbox"
              />
              {department.name}
            </label>
          ))}
        </div>
        <input className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setPeopleQuery(event.target.value)} placeholder="Add specific people" value={peopleQuery} />
        <div className="flex flex-wrap gap-1">
          {people.map((person) => (
            <button
              className="rounded-full border border-border px-2 py-1 text-xs"
              key={person.id}
              onClick={() => setUserIds((current) => (current.includes(person.id) ? current : [...current, person.id]))}
              type="button"
            >
              {person.name || person.username}
            </button>
          ))}
        </div>
        {userIds.length > 0 ? <p className="text-xs text-muted-foreground">{userIds.length} selected people</p> : null}
        <label className="block text-sm">
          Expiry
          <input className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2" onChange={(event) => setExpiresAt(event.target.value)} type="datetime-local" value={expiresAt} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input checked={requireAck} onChange={(event) => setRequireAck(event.target.checked)} type="checkbox" />
          Ask people to acknowledge
        </label>
        {!noticeId ? <input onChange={(event) => setFile(event.target.files?.[0] ?? null)} type="file" /> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button className="rounded-xl border border-border px-3 py-2 text-sm" onClick={() => void save(false)} type="button">
            Save draft
          </button>
          <button className="rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">
            Publish
          </button>
        </div>
      </form>
    </CommsFrame>
  );
}
