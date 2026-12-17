"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { JobWeek, type CalendarJob } from "@/components/admin/job-week";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/ui/input";
import { SitePending } from "@/components/site-loading";
import { Notice } from "@/components/ui/notice";
import { panelClass } from "@/components/admin/panel";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type TicketStatus = "PENDING" | "APPROVED" | "DENIED" | "CHAT" | "ACCEPTED" | "DONE";

type Person = { id: string; name: string | null; username: string };

type Ticket = {
  id: string;
  number: number;
  title: string;
  description: string;
  status: TicketStatus;
  startsAt: string;
  endsAt: string;
  decisionNote: string | null;
  conversationId: string | null;
  acceptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  openedBy: Person | null;
  decidedBy: Person | null;
  acceptedBy: Person | null;
};

const statusLabel: Record<TicketStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Assigned",
  DENIED: "Denied",
  CHAT: "Moved to chat",
  ACCEPTED: "Accepted",
  DONE: "Done",
};

const statusClass: Record<TicketStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800",
  APPROVED: "bg-sky-50 text-sky-800",
  DENIED: "bg-rose-50 text-rose-700",
  CHAT: "bg-violet-50 text-violet-800",
  ACCEPTED: "bg-emerald-50 text-emerald-800",
  DONE: "bg-slate-100 text-slate-600",
};

function displayName(person: Person | null) {
  return person?.name?.trim() || person?.username || "—";
}

function localInputValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function TicketBoard({ boardPath, chatBase }: { boardPath: string; chatBase: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const selected = search.get("ticket");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [itReady, setItReady] = useState(true);
  const [viewerId, setViewerId] = useState("");
  const [access, setAccess] = useState({ manager: false, member: false });
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [denyId, setDenyId] = useState<string | null>(null);
  const [denyNote, setDenyNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const [form, setForm] = useState({
    title: "",
    description: "",
    startsAt: localInputValue(start),
    endsAt: localInputValue(end),
  });

  async function load() {
    const response = await fetch("/api/tickets");
    if (!response.ok) {
      setError("Could not load tickets.");
      setReady(true);
      return;
    }
    const data = (await response.json()) as {
      tickets: Ticket[];
      itReady: boolean;
      viewerId: string;
      access: { manager: boolean; member: boolean };
    };
    setTickets(data.tickets);
    setItReady(data.itReady);
    setViewerId(data.viewerId);
    setAccess(data.access);
    setReady(true);
  }

  useEffect(() => {
    void load();
    const refresh = window.setInterval(() => void load(), 8000);
    const clock = window.setInterval(() => setNow(Date.now()), 30000);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(clock);
    };
  }, []);

  const calendarJobs = useMemo<CalendarJob[]>(
    () =>
      tickets.map((ticket) => ({
        id: ticket.id,
        title: `${ticket.number} · ${statusLabel[ticket.status]} · ${ticket.title}`,
        status: ticket.status === "DONE" ? "COMPLETE" : ticket.status === "ACCEPTED" ? "ACTIVE" : "TODO",
        kind: null,
        startsAt: ticket.startsAt,
        endsAt: ticket.endsAt,
        bufferMinutes: 0,
        completedAt: ticket.completedAt,
        assignedUser: ticket.acceptedBy ?? ticket.openedBy,
      })),
    [tickets],
  );

  function elapsed(ticket: Ticket) {
    if (!ticket.acceptedAt) {
      return "—";
    }
    const endTime = ticket.completedAt ? new Date(ticket.completedAt).getTime() : now;
    const minutes = Math.max(0, Math.floor((endTime - new Date(ticket.acceptedAt).getTime()) / 60000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours ? `${hours}h ${String(rest).padStart(2, "0")}m` : `${rest}m`;
  }

  async function createTicket(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error || "Could not open the ticket.");
      return;
    }
    setForm((current) => ({ ...current, title: "", description: "" }));
    await load();
  }

  async function act(id: string, action: "approve" | "deny" | "chat" | "accept" | "done", note?: string) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    const data = (await response.json()) as { error?: string; conversationId?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error || "Could not update the ticket.");
      return;
    }
    setDenyId(null);
    setDenyNote("");
    if (action === "chat" && data.conversationId) {
      router.push(`${chatBase}/${data.conversationId}`);
      return;
    }
    await load();
  }

  async function exportTickets() {
    const response = await fetch("/api/tickets/export");
    if (!response.ok) {
      setError("Could not export tickets.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "it-tickets.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-4">
      <SitePending pending={!ready} />
      {error ? <Notice>{error}</Notice> : null}
      {!itReady ? <Notice>Create a department named IT and add its managers and members before tickets can be opened.</Notice> : null}

      <form className={`${panelClass} grid gap-4 p-5 lg:grid-cols-2`} onSubmit={createTicket}>
        <h2 className="text-base font-semibold tracking-tight lg:col-span-2">Open an IT ticket</h2>
        <label className="grid gap-2 text-sm">
          For
          <input
            className={controlClass}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            placeholder="What needs doing"
            required
            value={form.title}
          />
        </label>
        <label className="grid gap-2 text-sm lg:col-span-2">
          Details
          <textarea
            className={`${controlClass} min-h-24 py-2`}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            required
            value={form.description}
          />
        </label>
        <label className="grid gap-2 text-sm">
          Starts
          <input
            className={controlClass}
            onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))}
            required
            type="datetime-local"
            value={form.startsAt}
          />
        </label>
        <label className="grid gap-2 text-sm">
          Ends
          <input
            className={controlClass}
            onChange={(event) => setForm((current) => ({ ...current, endsAt: event.target.value }))}
            required
            type="datetime-local"
            value={form.endsAt}
          />
        </label>
        <div className="lg:col-span-2">
          <Button disabled={busy || !itReady} type="submit">
            Open ticket
          </Button>
        </div>
      </form>

      {access.member ? (
        <JobWeek
          heading="IT ticket calendar"
          hint="Each ticket sits on the time it was requested. The name on the card is who accepted it, or who opened it if it is still waiting."
          hrefFor={(id) => `${boardPath}?ticket=${id}`}
          jobs={calendarJobs}
        />
      ) : null}

      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <div>
            <h2 className="text-sm font-semibold">{access.member ? "IT board" : "Your tickets"}</h2>
            <p className="text-xs text-slate-500">
              {tickets.length} tickets
              {access.member ? " · Assign posts it on the IT notice board. Accept tells the whole department." : ""}
            </p>
          </div>
          {access.member ? (
            <Button onClick={() => void exportTickets()} size="sm" type="button" variant="outline">
              <Download />
              Export
            </Button>
          ) : null}
        </div>
        <div className="overflow-x-auto px-2 pt-2 pb-3">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="text-xs font-medium text-slate-500">
                <th className="px-3 py-3">Ticket</th>
                <th className="px-3 py-3">Opened by</th>
                <th className="px-3 py-3">For</th>
                <th className="px-3 py-3">Accepted by</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Timer</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr className={cn("border-t border-slate-100", selected === ticket.id && "bg-sky-50")} id={`ticket-${ticket.id}`} key={ticket.id}>
                  <td className="px-3 py-3 font-medium whitespace-nowrap">{ticket.number}</td>
                  <td className="px-3 py-3">
                    <span className="block">{displayName(ticket.openedBy)}</span>
                    <span className="text-xs text-slate-500">{formatDateTime(ticket.createdAt)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className="block font-medium">{ticket.title}</span>
                    <span className="line-clamp-2 text-xs text-slate-500">{ticket.description}</span>
                    {ticket.decisionNote ? <span className="mt-1 block text-xs text-rose-700">{ticket.decisionNote}</span> : null}
                  </td>
                  <td className="px-3 py-3">{displayName(ticket.acceptedBy)}</td>
                  <td className="px-3 py-3">
                    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold", statusClass[ticket.status])}>
                      {statusLabel[ticket.status]}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{elapsed(ticket)}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-2">
                      {access.manager && ticket.status === "PENDING" ? (
                        <>
                          <Button disabled={busy} onClick={() => void act(ticket.id, "approve")} size="sm" type="button">
                            Assign
                          </Button>
                          <Button disabled={busy} onClick={() => setDenyId(ticket.id)} size="sm" type="button" variant="outline">
                            Deny
                          </Button>
                          <Button disabled={busy} onClick={() => void act(ticket.id, "chat")} size="sm" type="button" variant="outline">
                            Move to chat
                          </Button>
                        </>
                      ) : null}
                      {access.member && ticket.status === "APPROVED" ? (
                        <Button disabled={busy} onClick={() => void act(ticket.id, "accept")} size="sm" type="button">
                          Accept
                        </Button>
                      ) : null}
                      {(access.manager || ticket.acceptedBy?.id === viewerId) && ticket.status === "ACCEPTED" ? (
                        <Button disabled={busy} onClick={() => void act(ticket.id, "done")} size="sm" type="button" variant="outline">
                          Done
                        </Button>
                      ) : null}
                      {ticket.conversationId ? (
                        <Button onClick={() => router.push(`${chatBase}/${ticket.conversationId}`)} size="sm" type="button" variant="ghost">
                          Open chat
                        </Button>
                      ) : null}
                    </div>
                    {denyId === ticket.id ? (
                      <div className="mt-2 grid gap-2">
                        <textarea
                          className={`${controlClass} min-h-16 py-2`}
                          onChange={(event) => setDenyNote(event.target.value)}
                          placeholder="Why this ticket is denied"
                          value={denyNote}
                        />
                        <Button disabled={busy || !denyNote.trim()} onClick={() => void act(ticket.id, "deny", denyNote)} size="sm" type="button" variant="destructive">
                          Confirm denial
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {tickets.length === 0 ? <p className="px-3 py-6 text-sm text-slate-500">No tickets yet.</p> : null}
        </div>
      </section>
    </div>
  );
}
