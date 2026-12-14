"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AdminFrame } from "../../AdminFrame";
import { JobStatusBadge } from "@/components/field/job-status-badge";
import { Button } from "@/components/ui/button";
import { controlClass, Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { jobPhotoLabel, type JobPhotoKind } from "@/lib/job-photos";
import { formatSlot, isJobKind, jobKindLabel, jobKinds, kindLabel, localDateTimeInput, meterRequired, personName, type JobKind } from "@/lib/job-schedule";

type JobStatus = "TODO" | "ACTIVE" | "COMPLETE";

type JobDetail = {
  id: string;
  title: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  address: string;
  status: JobStatus;
  kind: JobKind | null;
  meterNumber: string | null;
  secondMeterNumber: string | null;
  startsAt: string | null;
  endsAt: string | null;
  bufferMinutes: number;
  startedAt: string | null;
  completedAt: string | null;
  photos: {
    id: string;
    kind: JobPhotoKind;
    latitude: number;
    longitude: number;
    locationStatus: string;
    meterNumber: string | null;
    createdAt: string;
    imageUrl: string;
  }[];
  assignedBy: { id: string; name: string | null; username: string | null } | null;
  assignedUser: { id: string; name: string | null; username: string | null } | null;
  notes: {
    id: string;
    text: string;
    source: string;
    latitude: number | null;
    longitude: number | null;
    locationStatus: string | null;
    createdAt: string;
    user: { name: string | null; username: string | null } | null;
  }[];
  invoices: {
    id: string;
    number: string;
    items: { id: string; kind: string; description: string; amount: number }[];
  }[];
};

type StaffUser = {
  id: string;
  name: string | null;
  username: string | null;
  role: "ADMIN" | "OFFICE_USER" | "ROAD_USER";
};

type EditForm = {
  kind: JobKind;
  title: string;
  customerName: string;
  customerPhone: string;
  address: string;
  meterNumber: string;
  secondMeterNumber: string;
  assignedById: string;
  assignedUserId: string;
  startsAt: string;
  endsAt: string;
  bufferMinutes: string;
};

export default function AdminJobDetailPage() {
  const params = useParams<{ id: string }>();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [comment, setComment] = useState("");
  const [edit, setEdit] = useState<EditForm | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadJob() {
      const response = await fetch(`/api/jobs/${params.id}`);
      const data = (await response.json()) as { job?: JobDetail };

      if (!cancelled) {
        setJob(data.job ?? null);
      }
    }

    async function loadStaff() {
      const response = await fetch("/api/staff-users");
      const data = (await response.json()) as { users?: StaffUser[] };

      if (!cancelled) {
        setStaff(data.users ?? []);
      }
    }

    void loadJob();
    void loadStaff();

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  async function loadJob() {
    const response = await fetch(`/api/jobs/${params.id}`);
    const data = (await response.json()) as { job?: JobDetail };
    setJob(data.job ?? null);
  }

  async function setStatus(status: JobStatus) {
    const response = await fetch(`/api/jobs/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });

    const data = (await response.json()) as { error?: string };

    if (!response.ok) {
      setMessage(data.error || "Could not update status.");
      return;
    }

    setMessage("");
    await loadJob();
  }

  function openEdit() {
    if (!job) {
      return;
    }

    setEdit({
      kind: job.kind ?? "NEW_METER",
      title: job.title,
      customerName: job.customerName,
      customerPhone: job.customerPhone ?? "",
      address: job.address,
      meterNumber: job.meterNumber ?? "",
      secondMeterNumber: job.secondMeterNumber ?? "",
      assignedById: job.assignedBy?.id ?? "",
      assignedUserId: job.assignedUser?.id ?? "",
      startsAt: job.startsAt ? localDateTimeInput(new Date(job.startsAt)) : "",
      endsAt: job.endsAt ? localDateTimeInput(new Date(job.endsAt)) : "",
      bufferMinutes: String(job.bufferMinutes),
    });
    setEditing(true);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!edit) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`/api/jobs/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(edit),
      });
      const data = (await response.json()) as { error?: string; travelNote?: string };

      if (!response.ok) {
        setMessage(data.error || "Could not update the job.");
        return;
      }

      setEditing(false);
      setMessage(data.travelNote ? `Job updated. ${data.travelNote}` : "Job updated.");
      await loadJob();
    } finally {
      setSaving(false);
    }
  }

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!comment.trim()) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`/api/jobs/${params.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: comment, source: "comment" }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setMessage(data.error || "Could not save the comment.");
        return;
      }

      setComment("");
      setMessage("Comment saved.");
      await loadJob();
    } finally {
      setSaving(false);
    }
  }

  if (!job) {
    return (
      <AdminFrame kicker="Job card" title="Job">
        <p className="text-sm text-muted-foreground">Loading job...</p>
      </AdminFrame>
    );
  }

  const photos = job.photos ?? [];
  const scannedMeter = photos.find((photo) => photo.kind === "START_METER")?.meterNumber;

  return (
    <AdminFrame kicker="Job card" title={job.title}>
      {message ? <Notice>{message}</Notice> : null}

      {editing && edit ? (
        <form className="grid gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:grid-cols-2" onSubmit={saveEdit}>
          <h2 className="text-base font-semibold tracking-tight sm:col-span-2">Edit job</h2>
          <div className="grid gap-2">
            <Label htmlFor="edit-kind">Job type</Label>
            <select
              className={controlClass}
              id="edit-kind"
              onChange={(event) => {
                if (isJobKind(event.target.value)) {
                  setEdit({ ...edit, kind: event.target.value });
                }
              }}
              value={edit.kind}
            >
              {jobKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {jobKindLabel[kind]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-title">Job title</Label>
            <Input id="edit-title" onChange={(event) => setEdit({ ...edit, title: event.target.value })} required value={edit.title} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-customer">Customer</Label>
            <Input id="edit-customer" onChange={(event) => setEdit({ ...edit, customerName: event.target.value })} required value={edit.customerName} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-phone">Phone</Label>
            <Input id="edit-phone" onChange={(event) => setEdit({ ...edit, customerPhone: event.target.value })} value={edit.customerPhone} />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="edit-address">Address</Label>
            <Input id="edit-address" onChange={(event) => setEdit({ ...edit, address: event.target.value })} required value={edit.address} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-meter">Meter number</Label>
            <Input
              id="edit-meter"
              onChange={(event) => setEdit({ ...edit, meterNumber: event.target.value })}
              required={meterRequired(edit.kind)}
              value={edit.meterNumber}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-second-meter">Second meter number</Label>
            <Input
              id="edit-second-meter"
              onChange={(event) => setEdit({ ...edit, secondMeterNumber: event.target.value })}
              value={edit.secondMeterNumber}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-by">Assigned by</Label>
            <select className={controlClass} id="edit-by" onChange={(event) => setEdit({ ...edit, assignedById: event.target.value })} required value={edit.assignedById}>
              <option value="">Choose an office person</option>
              {staff
                .filter((person) => person.role !== "ROAD_USER")
                .map((person) => (
                  <option key={person.id} value={person.id}>
                    {personName(person) || person.username}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-to">Assigned to</Label>
            <select className={controlClass} id="edit-to" onChange={(event) => setEdit({ ...edit, assignedUserId: event.target.value })} required value={edit.assignedUserId}>
              <option value="">Choose a person</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {personName(person) || person.username}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-start">Expected start</Label>
            <Input id="edit-start" onChange={(event) => setEdit({ ...edit, startsAt: event.target.value })} required type="datetime-local" value={edit.startsAt} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-end">Expected end</Label>
            <Input id="edit-end" onChange={(event) => setEdit({ ...edit, endsAt: event.target.value })} required type="datetime-local" value={edit.endsAt} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-buffer">Travel buffer (minutes)</Label>
            <Input id="edit-buffer" min={0} onChange={(event) => setEdit({ ...edit, bufferMinutes: event.target.value })} type="number" value={edit.bufferMinutes} />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button disabled={saving} type="submit">
              Save changes
            </Button>
            <Button disabled={saving} onClick={() => setEditing(false)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-3">
        <article className="grid h-fit gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <JobStatusBadge status={job.status} />
          <h2 className="text-base font-semibold">{job.customerName}</h2>
          <p className="text-muted-foreground">{job.address}</p>
          {job.customerPhone ? <p className="text-muted-foreground">{job.customerPhone}</p> : null}
          <p className="text-muted-foreground">{kindLabel(job.kind)}</p>
          {job.meterNumber ? <p className="text-muted-foreground">Meter {job.meterNumber}</p> : null}
          {job.secondMeterNumber ? <p className="text-muted-foreground">Second meter {job.secondMeterNumber}</p> : null}
          {scannedMeter ? <p className="text-muted-foreground">Meter read {scannedMeter}</p> : null}
          <p className="text-muted-foreground">Assigned by {personName(job.assignedBy) || "not recorded"}</p>
          <p className="text-muted-foreground">Assigned to {personName(job.assignedUser) || "nobody"}</p>
          {job.startsAt && job.endsAt ? (
            <p className="text-muted-foreground">Expected {formatSlot(job.startsAt, job.endsAt)}</p>
          ) : null}
          {job.bufferMinutes ? <p className="text-muted-foreground">Travel buffer {job.bufferMinutes} min after the expected end</p> : null}
          <p className="text-muted-foreground">
            {job.startedAt
              ? `Started ${new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short" }).format(new Date(job.startedAt))}`
              : "Not started yet"}
          </p>
          <p className="text-muted-foreground">
            {job.completedAt
              ? `Finished ${new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short" }).format(new Date(job.completedAt))}`
              : "Not finished yet"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={`/api/jobs/${job.id}/pdf`}>Download job card</a>
            </Button>
            <Button onClick={() => setStatus("TODO")} size="sm" type="button" variant="outline">
              To do
            </Button>
            <Button onClick={() => setStatus("ACTIVE")} size="sm" type="button" variant="outline">
              Active
            </Button>
            <Button onClick={() => setStatus("COMPLETE")} size="sm" type="button" variant="outline">
              Complete
            </Button>
            <Button onClick={openEdit} size="sm" type="button" variant="outline">
              Edit job
            </Button>
          </div>
        </article>

        <article className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <h2 className="text-base font-semibold tracking-tight">Comments</h2>
          <form className="grid gap-2" onSubmit={addComment}>
            <Textarea onChange={(event) => setComment(event.target.value)} placeholder="Leave a comment" rows={3} value={comment} />
            <Button disabled={saving || !comment.trim()} type="submit" variant="secondary">
              Add comment
            </Button>
          </form>
          {job.notes.map((note) => (
            <article className="grid gap-1 rounded-lg border p-3 text-sm" key={note.id}>
              <strong className="capitalize">{note.source}</strong>
              <p>{note.text}</p>
              <p className="text-muted-foreground">
                {note.latitude != null && note.longitude != null
                  ? `${note.latitude}, ${note.longitude}`
                  : note.locationStatus || "No GPS"}
              </p>
            </article>
          ))}
          {job.notes.length === 0 ? <p className="text-sm text-muted-foreground">No comments yet.</p> : null}
        </article>

        <article className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <h2 className="text-base font-semibold tracking-tight">Invoices</h2>
          {job.invoices.map((invoice) => (
            <article className="grid gap-1 rounded-lg border p-3 text-sm" key={invoice.id}>
              <div className="flex items-center justify-between gap-3">
                <strong>{invoice.number}</strong>
                <a className="text-sm font-medium underline-offset-4 hover:underline" href={`/api/invoices/${invoice.id}/pdf`}>
                  PDF
                </a>
              </div>
              {invoice.items.map((item) => (
                <p key={item.id}>
                  {item.kind}: {item.description} — R{item.amount}
                </p>
              ))}
            </article>
          ))}
          {job.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoice yet.</p> : null}
        </article>
      </section>

      <section className="grid gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h2 className="text-base font-semibold tracking-tight">Photos</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {(["START_METER", "END_METER", "END_SITE"] as const).map((kind) => {
            const photo = photos.find((item) => item.kind === kind);

            return (
              <figure className="grid gap-2" key={kind}>
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt={jobPhotoLabel[kind]} className="h-64 w-full rounded-lg border object-cover" src={photo.imageUrl} />
                ) : (
                  <div className="flex h-64 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                    Not taken yet
                  </div>
                )}
                <figcaption className="text-sm text-muted-foreground">
                  {jobPhotoLabel[kind]}
                  {photo ? ` · ${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}` : ""}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>
    </AdminFrame>
  );
}
