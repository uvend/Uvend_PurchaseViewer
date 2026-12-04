import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, syncDepartmentChannels } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string; userId: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id, userId } = await context.params;
  const membership = await prisma.departmentMembership.findUnique({
    where: { userId_departmentId: { userId: user.userId, departmentId: id } },
  });

  if (user.role !== "ADMIN" && membership?.role !== "MANAGER") {
    return NextResponse.json({ error: "Department manager access required" }, { status: 401 });
  }

  try {
    await prisma.departmentMembership.delete({
      where: { userId_departmentId: { userId, departmentId: id } },
    });
    await syncDepartmentChannels(id);
    await audit(user.userId, "department.members.remove", id, userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not remove member");
    return NextResponse.json({ error: message }, { status });
  }
}
