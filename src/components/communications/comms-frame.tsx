"use client";

import Link from "next/link";
import { AdminFrame } from "@/app/admin/AdminFrame";

export function CommsFrame({
  title,
  subtitle,
  backHref,
  fill = false,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  fill?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AdminFrame
      actions={
        backHref ? (
          <Link className="rounded-full px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted" href={backHref}>
            Back
          </Link>
        ) : null
      }
      fill={fill}
      kicker={subtitle || "Company messages"}
      title={title}
    >
      {children}
    </AdminFrame>
  );
}
