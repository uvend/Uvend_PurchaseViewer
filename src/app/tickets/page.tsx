"use client";

import { Suspense } from "react";
import { FieldShell } from "@/components/field/field-shell";
import { TicketBoard } from "@/components/admin/ticket-board";

export default function FieldTicketsPage() {
  return (
    <FieldShell subtitle="Open a ticket for the IT department" title="Tickets" wide>
      <Suspense fallback={null}>
        <TicketBoard boardPath="/tickets" chatBase="/admin/communications/c" />
      </Suspense>
    </FieldShell>
  );
}
