import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, departmentIdsFor } from "@/lib/communications";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  try {
    const mine = await departmentIdsFor(user.userId);
    const departments = await withDbRetry(() =>
      prisma.department.findMany({
        orderBy: { name: "asc" },
        include: {
          memberships: { select: { userId: true, role: true } },
          channels: { where: { kind: "DEPARTMENT" }, select: { id: true, name: true } },
        },
      }),
    );

    return NextResponse.json({
      departments: departments.map((department) => ({
        id: department.id,
        name: department.name,
        description: department.description,
        memberCount: department.memberships.length,
        myRole: mine.find((row) => row.departmentId === department.id)?.role ?? null,
        channels: department.channels,
      })),
    });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load departments");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 401 });
  }

  const body = (await request.json()) as { name?: string; description?: string };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json({ error: "Add a department name." }, { status: 400 });
  }

  try {
    const department = await withDbRetry(() =>
      prisma.department.create({
        data: { name, description: body.description?.trim() || null },
      }),
    );
    await audit(user.userId, "department.create", department.id, name);
    return NextResponse.json({ department });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create department");
    return NextResponse.json({ error: message }, { status });
  }
}
