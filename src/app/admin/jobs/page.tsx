"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { AdminFrame } from "../AdminFrame";
import { JobWeek } from "@/components/admin/job-week";
import { JobStatusBadge } from "@/components/field/job-status-badge";
import { Button } from "@/components/ui/button";
import { controlClass, Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SitePending } from "@/components/site-loading";
import { Notice } from "@/components/ui/notice";
import { panelClass } from "@/components/admin/panel";
import { formatDateTime } from "@/lib/format";
import { defaultTimeSlot, formatSlot, isJobKind, jobKindLabel, jobKinds, kindLabel, localDateTimeInput, meterRequired, personName, type JobKind } from "@/lib/job-schedule";
import { initials } from "@/lib/format";

type JobStatus = "TODO" | "ACTIVE" | "COMPLETE";
type StaffRole = "ADMIN" | "OFFICE_USER" | "ROAD_USER";

type StaffUser = {
  id: string;
  name: string | null;
  username: string | null;
  role: StaffRole;
};

type JobRow = {
  id: string;
  title: string;
  customerName: string;
  customerPhone: string | null;
  address: string;
  status: JobStatus;
  kind: JobKind | null;
  meterNumber: string | null;
  secondMeterNumber: string | null;
  startsAt: string | null;
  endsAt: string | null;
  bufferMinutes: number;
  completedAt: string | null;
  assignedBy: StaffUser | null;
  assignedUser: StaffUser | null;
  notes: { id: string }[];
  invoices: { id: string }[];
};

type JobForm = {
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

const statusLabel: Record<JobStatus, string> = {
  TODO: "To do",
  ACTIVE: "Active",
  COMPLETE: "Complete",
};

const emptyForm: JobForm = {
  kind: "NEW_METER",
  title: "Meter Installation",
  customerName: "",
  customerPhone: "",
  address: "",
  meterNumber: "",
  secondMeterNumber: "",
  assignedById: "",
  assignedUserId: "",
  startsAt: "",
  endsAt: "",
  bufferMinutes: "0",
};

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [filter, setFilter] = useState<"ALL" | JobStatus>("ALL");
  const [form, setForm] = useState<JobForm>(emptyForm);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [ready, setReady] = useState(false);
  const [slot, setSlot] = useState<{
    startsAt: string;
    endsAt: string;
    jobId: string;
    assignedUserId: string;
    bufferMinutes: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [jobsResponse, staffResponse, meResponse] = await Promise.all([
        fetch("/api/jobs"),
        fetch("/api/staff-users"),
        fetch("/api/auth/me"),
      ]);
      const jobsData = (await jobsResponse.json()) as { jobs?: JobRow[] };
      const staffData = (await staffResponse.json()) as { users?: StaffUser[] };
      const meData = (await meResponse.json()) as { user?: { userId: string } };

      if (cancelled) {
        return;
      }

      setJobs(jobsData.jobs ?? []);
      setStaff(staffData.users ?? []);
      setForm((current) => ({
        ...current,
        ...defaultTimeSlot(),
        assignedById: current.assignedById || meData.user?.userId || "",
      }));
      setReady(true);
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function loadJobs() {
    const response = await fetch("/api/jobs");
    const data = (await response.json()) as { jobs?: JobRow[] };
    setJobs(data.jobs ?? []);
  }

  const visible = useMemo(() => jobs.filter((job) => filter === "ALL" || job.status === filter), [filter, jobs]);
  const assigners = staff.filter((person) => person.role === "ADMIN" || person.role === "OFFICE_USER");
  const assignees = staff.filter((person) => person.role === "ROAD_USER");
  const assigneeChoices = assignees.length > 0 ? assignees : staff;
  const selectedAssignee = staff.find((person) => person.id === form.assignedUserId);

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await response.json()) as { error?: string; travelNote?: string };

    if (!response.ok) {
      setMessage(data.error || "Could not create job card.");
      return;
    }

    setForm((current) => ({
      ...emptyForm,
      ...defaultTimeSlot(),
      assignedById: current.assignedById,
    }));
    setMessage(data.travelNote ? `Job card created. ${data.travelNote}` : "Job card created. The travel buffer after it is held on the calendar.");
    setCreating(false);
    await loadJobs();
  }

  function pickSlot(startsAt: Date) {
    const end = new Date(startsAt);
    end.setHours(end.getHours() + 2);
    const openJob = jobs.find((job) => job.status !== "COMPLETE");
    setSlot({
      startsAt: localDateTimeInput(startsAt),
      endsAt: localDateTimeInput(end),
      jobId: openJob?.id ?? "",
      assignedUserId: openJob?.assignedUser?.id || form.assignedUserId,
      bufferMinutes: String(openJob?.bufferMinutes ?? form.bufferMinutes ?? 0),
    });
    setForm((current) => ({
      ...current,
      startsAt: localDateTimeInput(startsAt),
      endsAt: localDateTimeInput(end),
    }));
  }

  async function assignSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const job = jobs.find((item) => item.id === slot?.jobId);

    if (!slot || !job) {
      setMessage("Choose a job card for this time.");
      return;
    }

    const response = await fetch(`/api/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: job.kind,
        meterNumber: job.meterNumber,
        secondMeterNumber: job.secondMeterNumber,
        assignedById: job.assignedBy?.id || form.assignedById,
        assignedUserId: slot.assignedUserId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        bufferMinutes: Number(slot.bufferMinutes || 0),
        title: job.title,
        customerName: job.customerName,
        address: job.address,
      }),
    });
    const data = (await response.json()) as { error?: string; travelNote?: string };

    if (!response.ok) {
      setMessage(data.error || "Could not place that job.");
      return;
    }

    setMessage(data.travelNote ? `Job placed on the calendar. ${data.travelNote}` : "Job placed on the calendar, with the travel buffer held after it.");
    setSlot(null);
    await loadJobs();
  }

  function chooseKind(kind: string) {
    if (!isJobKind(kind)) {
      return;
    }

    const presets = new Set<string>([...Object.values(jobKindLabel), "New meter"]);

    setForm((current) => ({
      ...current,
      kind,
      title: current.title === "" || presets.has(current.title) ? jobKindLabel[kind] : current.title,
    }));
  }

  return (
    <AdminFrame
      actions={
        <Button onClick={() => setCreating((current) => !current)} type="button">
          <Plus />
          {creating ? "Close" : "New job"}
        </Button>
      }
      kicker="Job cards for field staff"
      title="Jobs"
    >
      <SitePending pending={!ready} />
      <div className="flex flex-wrap gap-2">
        {(["ALL", "TODO", "ACTIVE", "COMPLETE"] as const).map((status) => (
          <Button
            key={status}
            onClick={() => setFilter(status)}
            size="sm"
            type="button"
            variant={filter === status ? "default" : "outline"}
          >
            {status === "ALL" ? "All" : statusLabel[status]}
          </Button>
        ))}
      </div>

      {message ? <Notice>{message}</Notice> : null}

      {creating ? (
      <section className="grid gap-4">
        <form className={`${panelClass} grid h-fit max-w-3xl gap-4 p-5 lg:grid-cols-2`} id="new-job" onSubmit={createJob}>
          <h2 className="text-base font-semibold tracking-tight lg:col-span-2">New job card</h2>
          <div className="grid gap-2">
            <Label htmlFor="job-kind">Job type</Label>
            <select className={controlClass} id="job-kind" onChange={(event) => chooseKind(event.target.value)} value={form.kind}>
              {jobKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {jobKindLabel[kind]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-title">Job title</Label>
            <Input id="job-title" onChange={(event) => setForm({ ...form, title: event.target.value })} required value={form.title} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="customer">Customer</Label>
            <Input
              id="customer"
              onChange={(event) => setForm({ ...form, customerName: event.target.value })}
              required
              value={form.customerName}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" onChange={(event) => setForm({ ...form, customerPhone: event.target.value })} value={form.customerPhone} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="address">Address</Label>
            <Input id="address" onChange={(event) => setForm({ ...form, address: event.target.value })} required value={form.address} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="meter">Meter number</Label>
            <Input
              id="meter"
              onChange={(event) => setForm({ ...form, meterNumber: event.target.value })}
              required={meterRequired(form.kind)}
              value={form.meterNumber}
            />
            {meterRequired(form.kind) ? null : <p className="text-xs text-slate-500">Optional for this job type.</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="second-meter">Second meter number</Label>
            <Input
              id="second-meter"
              onChange={(event) => setForm({ ...form, secondMeterNumber: event.target.value })}
              value={form.secondMeterNumber}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="assigned-by">Assigned by</Label>
            <select
              className={controlClass}
              id="assigned-by"
              onChange={(event) => setForm({ ...form, assignedById: event.target.value })}
              required
              value={form.assignedById}
            >
              <option value="">Choose an office person</option>
              {(assigners.length > 0 ? assigners : staff).map((person) => (
                <option key={person.id} value={person.id}>
                  {personName(person) || person.username}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="assigned-to">Assigned to</Label>
            <select
              className={controlClass}
              id="assigned-to"
              onChange={(event) => setForm({ ...form, assignedUserId: event.target.value })}
              required
              value={form.assignedUserId}
            >
              <option value="">Choose a road user</option>
              {assigneeChoices.map((person) => (
                <option key={person.id} value={person.id}>
                  {personName(person) || person.username}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 lg:col-span-2">
            <div className="grid gap-2">
              <Label htmlFor="starts-at">Expected start</Label>
              <Input
                id="starts-at"
                onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
                required
                type="datetime-local"
                value={form.startsAt}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ends-at">Expected end</Label>
              <Input
                id="ends-at"
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
                required
                type="datetime-local"
                value={form.endsAt}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="buffer">Travel buffer (minutes)</Label>
              <Input
                id="buffer"
                min={0}
                onChange={(event) => setForm({ ...form, bufferMinutes: event.target.value })}
                type="number"
                value={form.bufferMinutes}
              />
            </div>
          </div>
          <Button className="lg:col-span-2 lg:justify-self-start" type="submit">Add job card</Button>
        </form>
      </section>
      ) : null}

      <section className={panelClass}>
        <div className="px-5 pt-4">
          <h2 className="text-sm font-semibold">{visible.length} jobs</h2>
          <p className="text-xs text-slate-500">Expected end is the booked finish. Finished is when the field user pressed Done.</p>
        </div>
        <div className="grid gap-2 px-3 pt-3 pb-4 lg:hidden">
          {visible.map((job) => {
            const assignee = personName(job.assignedUser) || "Unassigned";

            return (
              <Link className="grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" href={`/admin/jobs/${job.id}`} key={job.id}>
                <span className="flex items-center justify-between gap-2">
                  <strong>{job.title}</strong>
                  <JobStatusBadge status={job.status} />
                </span>
                <span className="text-slate-600">{job.customerName}</span>
                <span className="text-slate-500">
                  {kindLabel(job.kind)}
                  {job.meterNumber ? ` · Meter ${job.meterNumber}` : ""}
                  {job.secondMeterNumber ? ` · Second meter ${job.secondMeterNumber}` : ""}
                </span>
                <span className="text-slate-500">{assignee}</span>
                <span className="text-slate-500">
                  {job.startsAt && job.endsAt ? formatSlot(job.startsAt, job.endsAt) : "Not booked"}
                </span>
              </Link>
            );
          })}
          {visible.length === 0 ? <p className="px-1 py-4 text-sm text-slate-500">No jobs in this filter.</p> : null}
        </div>
        <div className="hidden overflow-x-auto px-2 pt-2 pb-3 lg:block">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="text-xs font-medium text-slate-500">
                <th className="px-3 py-3">Job</th>
                <th className="px-3 py-3">Customer</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Assigned</th>
                <th className="px-3 py-3">Slot</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((job) => {
                const assignee = personName(job.assignedUser) || "Unassigned";

                return (
                  <tr className="border-t border-slate-100 hover:bg-slate-50" key={job.id}>
                    <td className="px-3 py-3">
                      <Link className="font-medium hover:underline" href={`/admin/jobs/${job.id}`}>
                        {job.title}
                      </Link>
                      <span className="block text-xs text-slate-500">
                        {job.meterNumber ? `Meter ${job.meterNumber}` : job.address}
                        {job.secondMeterNumber ? ` · ${job.secondMeterNumber}` : ""}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">{job.customerName}</td>
                    <td className="px-3 py-3 text-slate-600">{kindLabel(job.kind)}</td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                          {initials(assignee)}
                        </span>
                        {assignee}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {job.startsAt && job.endsAt ? (
                        <span className="block">
                          Expected {formatSlot(job.startsAt, job.endsAt)}
                          {job.bufferMinutes ? ` · ${job.bufferMinutes} min travel` : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                      {job.completedAt ? <span className="block text-xs">Finished {formatDateTime(job.completedAt)}</span> : null}
                    </td>
                    <td className="px-3 py-3">
                      <JobStatusBadge status={job.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 ? <p className="px-3 py-6 text-sm text-slate-500">No jobs in this filter.</p> : null}
        </div>
      </section>

      {slot ? (
        <form className={`${panelClass} grid gap-3 p-5 md:grid-cols-2`} onSubmit={assignSlot}>
          <div className="md:col-span-2">
            <h2 className="text-sm font-semibold">Place a job on this time</h2>
            <p className="text-xs text-slate-500">Expected end is the booked finish. Travel buffer is held after it so the next job is not on top of the drive.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slot-job">Job card</Label>
            <select
              className={controlClass}
              id="slot-job"
              onChange={(event) => {
                const job = jobs.find((item) => item.id === event.target.value);
                setSlot({
                  ...slot,
                  jobId: event.target.value,
                  assignedUserId: job?.assignedUser?.id || slot.assignedUserId,
                  bufferMinutes: String(job?.bufferMinutes ?? slot.bufferMinutes),
                });
              }}
              required
              value={slot.jobId}
            >
              <option value="">Choose a job card</option>
              {jobs
                .filter((job) => job.status !== "COMPLETE")
                .map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                    {job.customerName ? ` · ${job.customerName}` : ""}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slot-person">Assigned to</Label>
            <select
              className={controlClass}
              id="slot-person"
              onChange={(event) => setSlot({ ...slot, assignedUserId: event.target.value })}
              required
              value={slot.assignedUserId}
            >
              <option value="">Choose a road user</option>
              {assigneeChoices.map((person) => (
                <option key={person.id} value={person.id}>
                  {personName(person) || person.username}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slot-start">Expected start</Label>
            <Input id="slot-start" onChange={(event) => setSlot({ ...slot, startsAt: event.target.value })} required type="datetime-local" value={slot.startsAt} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slot-end">Expected end</Label>
            <Input id="slot-end" onChange={(event) => setSlot({ ...slot, endsAt: event.target.value })} required type="datetime-local" value={slot.endsAt} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slot-buffer">Travel buffer (minutes)</Label>
            <Input
              id="slot-buffer"
              min={0}
              onChange={(event) => setSlot({ ...slot, bufferMinutes: event.target.value })}
              type="number"
              value={slot.bufferMinutes}
            />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit">Place on calendar</Button>
            <Button onClick={() => setSlot(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <JobWeek
        draft={
          form.startsAt && form.endsAt
            ? {
                title: form.title,
                assignedUserId: form.assignedUserId,
                startsAt: new Date(form.startsAt).toISOString(),
                endsAt: new Date(form.endsAt).toISOString(),
                assigneeName: personName(selectedAssignee),
                bufferMinutes: Number(form.bufferMinutes) || 0,
              }
            : null
        }
        jobs={jobs}
        onPickSlot={pickSlot}
      />
    </AdminFrame>
  );
}
