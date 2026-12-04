import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const categories = await prisma.announcementCategory.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ categories });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 401 });
  }

  const body = (await request.json()) as { name?: string };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json({ error: "Add a category name." }, { status: 400 });
  }

  try {
    const category = await prisma.announcementCategory.create({ data: { name } });
    await audit(user.userId, "category.create", category.id, name);
    return NextResponse.json({ category });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create category");
    return NextResponse.json({ error: message }, { status });
  }
}
