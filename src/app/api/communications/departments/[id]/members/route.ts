import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, syncDepartmentChannels } from "@/lib/communications";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";

async function canManage(userId: string, role: string, departmentId: string) {
  if (role === "ADMIN") {
    return true;
  }

  const membership = await prisma.departmentMembership.findUnique({
    where: { userId_departmentId: { userId, departmentId } },
  });
  return membership?.role === "MANAGER";
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!(await canManage(user.userId, user.role, id))) {
    return NextResponse.json({ error: "Department manager access required" }, { status: 401 });
  }

  const body = (await request.json()) as { userIds?: string[]; role?: "MEMBER" | "MANAGER" };
  const userIds = [...new Set(body.userIds ?? [])];
  const memberRole = body.role === "MANAGER" ? "MANAGER" : "MEMBER";

  try {
    await withDbRetry(async () => {
      for (const userId of userIds) {
        await prisma.departmentMembership.upsert({
          where: { userId_departmentId: { userId, departmentId: id } },
          update: { role: memberRole },
          create: { userId, departmentId: id, role: memberRole },
        });
      }
    });
    await syncDepartmentChannels(id);
    await audit(user.userId, "department.members.add", id, userIds.join(","));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not add members");
    return NextResponse.json({ error: message }, { status });
  }
}
