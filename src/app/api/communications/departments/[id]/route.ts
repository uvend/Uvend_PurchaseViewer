import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, personSelect } from "@/lib/communications";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const department = await withDbRetry(() =>
      prisma.department.findUnique({
        where: { id },
        include: {
          memberships: { include: { user: { select: personSelect } } },
          channels: { where: { kind: "DEPARTMENT" }, select: { id: true, name: true, description: true } },
        },
      }),
    );

    if (!department) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 });
    }

    const mine = department.memberships.find((member) => member.userId === user.userId);
    if (!mine && user.role !== "ADMIN") {
      return NextResponse.json({
        department: {
          id: department.id,
          name: department.name,
          description: department.description,
          memberCount: department.memberships.length,
        },
      });
    }

    return NextResponse.json({ department, myRole: mine?.role ?? null });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load department");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as { name?: string; description?: string };

  try {
    const department = await withDbRetry(() =>
      prisma.department.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description.trim() || null } : {}),
        },
      }),
    );
    await audit(user.userId, "department.update", id);
    return NextResponse.json({ department });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not update department");
    return NextResponse.json({ error: message }, { status });
  }
}
