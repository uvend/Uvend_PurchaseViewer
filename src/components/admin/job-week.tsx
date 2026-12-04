"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { personName, type JobKind } from "@/lib/job-schedule";
import { cn } from "@/lib/utils";

type CalendarPerson = { id: string; name: string | null; username: string | null };

export type CalendarJob = {
  id: string;
  title: string;
  status: "TODO" | "ACTIVE" | "COMPLETE";
  kind: JobKind | null;
  startsAt: string | null;
  endsAt: string | null;
  bufferMinutes?: number;
  completedAt?: string | null;
  assignedUser: CalendarPerson | null;
};

type DraftSlot = {
  title: string;
  assignedUserId: string;
  startsAt: string;
  endsAt: string;
  assigneeName: string;
  bufferMinutes?: number;
};

const startHour = 7;
const endHour = 18;
const hourHeight = 42;
const swatches = ["bg-blue-950 text-white", "bg-sky-800 text-white", "bg-emerald-800 text-white", "bg-amber-700 text-white", "bg-violet-800 text-white"];

export function JobWeek({
  jobs,
  draft,
  onPickSlot,
  hrefFor,
  heading = "Time calendar",
  hint = "Click an open hour to place a job. The hatched block after a job is the travel buffer.",
}: {
  jobs: CalendarJob[];
  draft?: DraftSlot | null;
  onPickSlot?: (startsAt: Date) => void;
  hrefFor?: (id: string) => string;
  heading?: string;
  hint?: string;
}) {
  const [weekStart, setWeekStart] = useState<Date | null>(null);
  const [focusDay, setFocusDay] = useState<Date | null>(null);
  const days = useMemo(() => (weekStart ? Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)) : []), [weekStart]);

  useEffect(() => {
    setWeekStart(startOfWeek(new Date()));
    setFocusDay(startOfDay(new Date()));
  }, []);
  const people = useMemo(() => {
    const seen = new Map<string, string>();
    for (const job of jobs) {
      if (job.assignedUser) {
        seen.set(job.assignedUser.id, personName(job.assignedUser));
      }
    }
    if (draft?.assignedUserId) {
      seen.set(draft.assignedUserId, draft.assigneeName || seen.get(draft.assignedUserId) || "Selected person");
    }
    return [...seen.entries()];
  }, [draft, jobs]);

  return (
    <section className="grid gap-4 rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">{heading}</h2>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <div className="flex gap-2 lg:hidden">
          <Button onClick={() => focusDay && setFocusDay(addDays(focusDay, -1))} size="sm" type="button" variant="outline">
            Previous
          </Button>
          <Button onClick={() => setFocusDay(startOfDay(new Date()))} size="sm" type="button" variant="outline">
            Today
          </Button>
          <Button onClick={() => focusDay && setFocusDay(addDays(focusDay, 1))} size="sm" type="button" variant="outline">
            Next
          </Button>
        </div>
        <div className="hidden gap-2 lg:flex">
          <Button
            onClick={() => weekStart && setWeekStart(addDays(weekStart, -7))}
            size="sm"
            type="button"
            variant="outline"
          >
            Previous
          </Button>
          <Button onClick={() => setWeekStart(startOfWeek(new Date()))} size="sm" type="button" variant="outline">
            This week
          </Button>
          <Button
            onClick={() => weekStart && setWeekStart(addDays(weekStart, 7))}
            size="sm"
            type="button"
            variant="outline"
          >
            Next
          </Button>
        </div>
      </div>

      {people.length > 0 ? (
        <div className="flex flex-wrap gap-3 text-xs">
          {people.map(([id, name]) => (
            <span className="inline-flex items-center gap-2" key={id}>
              <span className={cn("size-2.5 rounded-full", swatches[colorIndex(id)].split(" ")[0])} />
              {name}
            </span>
          ))}
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span className="size-2.5 rounded-sm border border-dashed border-amber-700 bg-amber-100" />
            Travel buffer
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span className="h-0.5 w-2.5 bg-emerald-600" />
            Finished
          </span>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No bookings this week yet.</p>
      )}

      {focusDay ? (
        <div className="lg:hidden">
          <p className="mb-2 text-sm font-medium">
            {focusDay.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <div className="grid grid-cols-[44px_minmax(0,1fr)]">
            <div className="relative" style={{ height: (endHour - startHour) * hourHeight }}>
              {Array.from({ length: endHour - startHour + 1 }, (_, index) => (
                <span
                  className="absolute right-1 -translate-y-1/2 text-[10px] text-muted-foreground"
                  key={index}
                  style={{ top: index * hourHeight }}
                >
                  {String(startHour + index).padStart(2, "0")}
                </span>
              ))}
            </div>
            <DayColumn day={focusDay} draft={draft} hrefFor={hrefFor} jobs={jobs} onPickSlot={onPickSlot} />
          </div>
        </div>
      ) : null}

      {weekStart ? <div className="hidden overflow-x-auto lg:block">
        <div className="grid min-w-[820px] grid-cols-[52px_repeat(7,minmax(0,1fr))] gap-px">
          <div />
          {days.map((day) => (
            <div className="px-1 pb-2 text-center text-xs" key={day.toISOString()}>
              <div className="font-medium">{day.toLocaleDateString("en-ZA", { weekday: "short" })}</div>
              <div className="text-muted-foreground">{day.toLocaleDateString("en-ZA", { day: "numeric", month: "short" })}</div>
            </div>
          ))}
          <div className="relative" style={{ height: (endHour - startHour) * hourHeight }}>
            {Array.from({ length: endHour - startHour + 1 }, (_, index) => (
              <span
                className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground"
                key={index}
                style={{ top: index * hourHeight }}
              >
                {String(startHour + index).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((day) => (
            <DayColumn day={day} draft={draft} hrefFor={hrefFor} jobs={jobs} key={day.toISOString()} onPickSlot={onPickSlot} />
          ))}
        </div>
      </div> : <p className="text-sm text-muted-foreground">Loading the week...</p>}
    </section>
  );
}

function DayColumn({
  day,
  jobs,
  draft,
  onPickSlot,
  hrefFor,
}: {
  day: Date;
  jobs: CalendarJob[];
  draft?: DraftSlot | null;
  onPickSlot?: (startsAt: Date) => void;
  hrefFor?: (id: string) => string;
}) {
  const blocks = laneBlocks(
    jobs.flatMap((job) => {
      const placed = placeOnDay(day, job.startsAt, job.endsAt);
      if (!placed || !job.assignedUser) {
        return [];
      }

      const items: Array<
        { top: number; height: number; kind: "job" | "buffer"; job: CalendarJob; name: string; userId: string }
      > = [{ ...placed, kind: "job", job, name: personName(job.assignedUser), userId: job.assignedUser.id }];
      const bufferEnd = job.endsAt ? new Date(new Date(job.endsAt).getTime() + (job.bufferMinutes ?? 0) * 60_000).toISOString() : null;
      const buffer = job.bufferMinutes ? placeOnDay(day, job.endsAt, bufferEnd) : null;

      if (buffer) {
        items.push({ ...buffer, kind: "buffer", job, name: personName(job.assignedUser), userId: job.assignedUser.id });
      }

      return items;
    }),
  );
  const draftBlock = draft ? placeOnDay(day, draft.startsAt, draft.endsAt) : null;
  const draftBuffer =
    draft?.bufferMinutes && draft.endsAt
      ? placeOnDay(day, draft.endsAt, new Date(new Date(draft.endsAt).getTime() + draft.bufferMinutes * 60_000).toISOString())
      : null;

  return (
    <div className="relative border-l bg-background" style={{ height: (endHour - startHour) * hourHeight }}>
      {Array.from({ length: endHour - startHour }, (_, index) => (
        <button
          className="absolute inset-x-0 border-t border-dashed border-border/70 hover:bg-blue-50"
          key={index}
          onClick={() => onPickSlot?.(atHour(day, startHour + index))}
          style={{ top: index * hourHeight, height: hourHeight }}
          type="button"
          aria-label={`Assign a job at ${String(startHour + index).padStart(2, "0")}:00`}
        />
      ))}
      {blocks.map((block) => {
        const style = {
          top: block.top,
          height: block.height,
          left: `calc(${(100 / block.lanes) * block.lane}% + 2px)`,
          width: `calc(${100 / block.lanes}% - 4px)`,
        };

        if (block.kind === "buffer") {
          return (
            <div
              className="absolute z-10 overflow-hidden rounded-md border border-dashed border-amber-700 bg-amber-100 px-1.5 py-1 text-[10px] leading-tight text-amber-950"
              key={`${block.job.id}-buffer`}
              style={style}
            >
              <span className="block font-medium">Travel · {block.job.bufferMinutes} min</span>
              <span className="block truncate">{block.name}</span>
            </div>
          );
        }

        const done = block.job.completedAt ? clock(block.job.completedAt) : "";

        return (
          <Link
            className={cn(
              "absolute z-10 overflow-hidden rounded-md px-1.5 py-1 text-[10px] leading-tight",
              block.job.status === "COMPLETE" ? "border border-dashed bg-white text-slate-700" : swatches[colorIndex(block.userId)],
            )}
            href={hrefFor ? hrefFor(block.job.id) : `/admin/jobs/${block.job.id}`}
            key={block.job.id}
            style={style}
          >
            <span className="block truncate font-medium">{block.job.title}</span>
            <span className="block truncate">{block.name}</span>
            <span className="block truncate">
              {clock(block.job.startsAt)}–{clock(block.job.endsAt)}
            </span>
            {done ? <span className="block truncate">Done {done}</span> : null}
          </Link>
        );
      })}
      {jobs.map((job) => {
        const doneTop = minuteTop(day, job.completedAt);
        if (doneTop == null || !job.assignedUser) {
          return null;
        }

        return (
          <div
            className="pointer-events-none absolute z-20 h-0.5 bg-emerald-600"
            key={`${job.id}-done`}
            style={{ top: doneTop, left: 2, right: 2 }}
            title={`Finished ${clock(job.completedAt ?? null)}`}
          />
        );
      })}
      {draftBlock ? (
        <div
          className="pointer-events-none absolute inset-x-1 z-10 rounded-md border-2 border-dashed border-foreground/70 bg-foreground/10 px-1.5 py-1 text-[10px] leading-tight"
          style={{ top: draftBlock.top, height: draftBlock.height }}
        >
          <span className="block font-medium">{draft?.title || "New booking"}</span>
          <span className="block truncate">{draft?.assigneeName || "Choose a person"}</span>
        </div>
      ) : null}
      {draftBuffer ? (
        <div
          className="pointer-events-none absolute inset-x-1 z-10 rounded-md border border-dashed border-amber-700 bg-amber-100/80 px-1.5 py-1 text-[10px] text-amber-950"
          style={{ top: draftBuffer.top, height: draftBuffer.height }}
        >
          Travel · {draft?.bufferMinutes} min
        </div>
      ) : null}
    </div>
  );
}

function atHour(day: Date, hour: number) {
  const copy = new Date(day);
  copy.setHours(hour, 0, 0, 0);
  return copy;
}

function laneBlocks<T extends { top: number; height: number }>(blocks: T[]) {
  const sorted = [...blocks].sort((left, right) => left.top - right.top);
  const laneEnds: number[] = [];
  const placed = sorted.map((block) => {
    let lane = laneEnds.findIndex((end) => end <= block.top + 1);

    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(block.top + block.height);
    } else {
      laneEnds[lane] = block.top + block.height;
    }

    return { ...block, lane };
  });
  const lanes = Math.max(1, ...placed.map((block) => block.lane + 1));
  return placed.map((block) => ({ ...block, lanes }));
}

function placeOnDay(day: Date, startsAt: string | null | undefined, endsAt: string | null | undefined) {
  if (!startsAt || !endsAt) {
    return null;
  }

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const nextDay = addDays(dayStart, 1);

  if (end <= dayStart || start >= nextDay) {
    return null;
  }

  const windowStart = new Date(day);
  windowStart.setHours(startHour, 0, 0, 0);
  const windowEnd = new Date(day);
  windowEnd.setHours(endHour, 0, 0, 0);
  const visibleStart = new Date(Math.max(start.getTime(), windowStart.getTime()));
  const visibleEnd = new Date(Math.min(end.getTime(), windowEnd.getTime()));

  if (visibleEnd <= visibleStart) {
    return null;
  }

  const top = ((visibleStart.getTime() - windowStart.getTime()) / 3_600_000) * hourHeight;
  const height = Math.max(28, ((visibleEnd.getTime() - visibleStart.getTime()) / 3_600_000) * hourHeight);
  return { top, height };
}

function minuteTop(day: Date, value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const time = new Date(value);
  const windowStart = new Date(day);
  windowStart.setHours(startHour, 0, 0, 0);
  const windowEnd = new Date(day);
  windowEnd.setHours(endHour, 0, 0, 0);

  if (time < windowStart || time > windowEnd) {
    return null;
  }

  return ((time.getTime() - windowStart.getTime()) / 3_600_000) * hourHeight;
}

function clock(value: string | null) {
  if (!value) {
    return "";
  }

  return new Intl.DateTimeFormat("en-ZA", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

function colorIndex(id: string) {
  let hash = 0;
  for (const char of id) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash % swatches.length;
}

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfWeek(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  const day = copy.getDay();
  copy.setDate(copy.getDate() + (day === 0 ? -6 : 1 - day));
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}
