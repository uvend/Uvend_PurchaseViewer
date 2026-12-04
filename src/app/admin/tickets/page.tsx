"use client";

import { Suspense } from "react";
import { AdminFrame } from "../AdminFrame";
import { TicketBoard } from "@/components/admin/ticket-board";

export default function TicketsPage() {
  return (
    <AdminFrame kicker="IT department" title="Tickets">
      <Suspense fallback={null}>
        <TicketBoard boardPath="/admin/tickets" chatBase="/admin/communications/c" />
      </Suspense>
    </AdminFrame>
  );
}
