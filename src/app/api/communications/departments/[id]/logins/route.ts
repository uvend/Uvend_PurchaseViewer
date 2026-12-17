import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, syncDepartmentChannels } from "@/lib/communications";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { loginLocalPart } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as { name?: string; username?: string; password?: string };
  const name = body.name?.trim() ?? "";
  const local = loginLocalPart(body.username ?? "");
  const password = body.password ?? "";

  if (!name || local.length < 2) {
    return NextResponse.json({ error: "Add the person's name and a login, such as steve." }, { status: 400 });
  }

  if (password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }

  const department = await prisma.department.findUnique({ where: { id }, select: { id: true, slug: true, name: true } });

  if (!department?.slug) {
    return NextResponse.json({ error: "This department has no login name yet." }, { status: 400 });
  }

  const username = `${local}@${department.slug}`;
  const role = department.slug === "admin" || department.slug === "it" ? "ADMIN" : "OFFICE_USER";

  try {
    const created = await withDbRetry(() =>
      prisma.user.create({
        data: {
          name,
          username,
          passwordHash: hashPassword(password),
          role,
          departmentMemberships: {
            create: { departmentId: department.id, role: "MEMBER" },
          },
        },
        select: { id: true, name: true, username: true, role: true },
      }),
    );
    await syncDepartmentChannels(department.id);
    await audit(user.userId, "department.login.create", department.id, username);
    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create that login. It may already exist.");
    return NextResponse.json({ error: message }, { status });
  }
}
