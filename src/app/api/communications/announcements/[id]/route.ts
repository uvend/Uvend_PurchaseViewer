import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  announcementVisibleWhere,
  audienceUserIds,
  audit,
  departmentIdsFor,
  notifyUsers,
  personSelect,
} from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import type { AnnouncementPriority, AudienceKind } from "@prisma/client";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const memberships = await departmentIdsFor(user.userId);
  const announcement = await prisma.announcement.findFirst({
    where: {
      id,
      AND: [
        announcementVisibleWhere(
          user.userId,
          memberships.map((row) => row.departmentId),
          user.role === "ADMIN",
        ),
      ],
    },
    include: {
      category: true,
      author: { select: personSelect },
      audiences: true,
      attachments: { select: { id: true, fileName: true, mimeType: true } },
    },
  });

  if (!announcement) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }

  const current = await prisma.announcement.findUnique({ where: { id } });
  const read = await prisma.announcementRead.findUnique({
    where: { announcementId_userId_version: { announcementId: id, userId: user.userId, version: current?.version ?? 1 } },
  });
  const acknowledged = await prisma.announcementAcknowledgement.findUnique({
    where: { announcementId_userId_version: { announcementId: id, userId: user.userId, version: current?.version ?? 1 } },
  });

  return NextResponse.json({
    announcement: {
      ...announcement,
      reads: undefined,
      read: Boolean(read),
      acknowledged: Boolean(acknowledged),
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.announcement.findUnique({ where: { id }, include: { audiences: true } });
  if (!existing) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }
  if (existing.authorId !== user.userId && user.role !== "ADMIN") {
    return NextResponse.json({ error: "You can only edit your own notices" }, { status: 403 });
  }

  const body = (await request.json()) as {
    title?: string;
    body?: string;
    categoryId?: string;
    priority?: AnnouncementPriority;
    requireAck?: boolean;
    expiresAt?: string | null;
    audience?: { company?: boolean; departmentIds?: string[]; userIds?: string[] };
  };

  const textChanged = (body.title !== undefined && body.title.trim() !== existing.title) || (body.body !== undefined && body.body.trim() !== existing.body);
  const nextVersion = existing.status === "PUBLISHED" && textChanged ? existing.version + 1 : existing.version;

  try {
    const updated = await prisma.announcement.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title.trim() } : {}),
        ...(body.body !== undefined ? { body: body.body.trim() } : {}),
        ...(body.categoryId ? { categoryId: body.categoryId } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
        ...(body.requireAck !== undefined ? { requireAck: body.requireAck } : {}),
        ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null } : {}),
        version: nextVersion,
      },
    });

    if (body.audience) {
      const rows: { kind: AudienceKind; departmentId?: string; userId?: string }[] = [];
      if (body.audience.company) rows.push({ kind: "COMPANY" });
      for (const departmentId of body.audience.departmentIds ?? []) rows.push({ kind: "DEPARTMENT", departmentId });
      for (const userId of body.audience.userIds ?? []) rows.push({ kind: "USER", userId });
      await prisma.announcementAudience.deleteMany({ where: { announcementId: id } });
      if (rows.length) {
        await prisma.announcementAudience.createMany({
          data: rows.map((row) => ({ announcementId: id, ...row })),
        });
      }
    }

    await audit(user.userId, "announcement.edit", id, `version ${nextVersion}`);
    if (existing.status === "PUBLISHED" && textChanged) {
      const recipients = await audienceUserIds(id);
      await notifyUsers(recipients, {
        kind: "ANNOUNCEMENT_UPDATED",
        title: updated.title,
        body: "This notice was updated.",
        announcementId: id,
        exceptUserId: user.userId,
      });
    }

    return NextResponse.json({ announcement: { id: updated.id, version: updated.version } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not update notice");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }
  if (existing.authorId !== user.userId && user.role !== "ADMIN") {
    return NextResponse.json({ error: "You can only withdraw your own notices" }, { status: 403 });
  }

  await prisma.announcement.update({ where: { id }, data: { status: "ARCHIVED" } });
  await audit(user.userId, "announcement.withdraw", id);
  return NextResponse.json({ ok: true });
}
