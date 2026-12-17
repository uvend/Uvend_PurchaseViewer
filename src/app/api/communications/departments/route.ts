import { NextResponse } from "next/server";
import { choosableModules, departmentPresets, isReservedSlug, slugifyDepartment, type AccessModule } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { audit, departmentIdsFor } from "@/lib/communications";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { ensureBuiltinDepartments, getAccess } from "@/lib/session-access";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  try {
    await ensureBuiltinDepartments();
    const access = await getAccess();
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
    const visible = departments.filter((department) => {
      if (access.tier === "admin") {
        return true;
      }
      return department.memberships.some((member) => member.userId === user.userId) || department.slug === access.slug;
    });

    return NextResponse.json({
      departments: visible.map((department) => ({
        id: department.id,
        name: department.name,
        slug: department.slug,
        modules: department.modules,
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

  const body = (await request.json()) as { name?: string; description?: string; modules?: string[] };
  const name = body.name?.trim() ?? "";
  const slug = slugifyDepartment(name);
  if (!name || !slug) {
    return NextResponse.json({ error: "Add a department name." }, { status: 400 });
  }
  if (isReservedSlug(slug) || departmentPresets[slug]) {
    return NextResponse.json({ error: "That department already exists. Add a person with a login like steve@" + slug + "." }, { status: 400 });
  }

  const modules = (body.modules ?? departmentPresets.sales.modules).filter((module): module is AccessModule =>
    choosableModules.includes(module as AccessModule),
  );

  try {
    const department = await withDbRetry(() =>
      prisma.department.create({
        data: {
          name,
          slug,
          modules: modules.length > 0 ? modules : [...departmentPresets.sales.modules],
          description: body.description?.trim() || null,
        },
      }),
    );
    await audit(user.userId, "department.create", department.id, name);
    return NextResponse.json({ department });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create department");
    return NextResponse.json({ error: message }, { status });
  }
}
