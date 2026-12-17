import { NextResponse } from "next/server";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { isJobKind } from "@/lib/job-schedule";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/session-access";

type ItemPayload = {
  description?: string;
  quantity?: number;
  unitPrice?: number;
};

const quoteInclude = {
  items: {
    orderBy: {
      createdAt: "asc" as const,
    },
  },
};

export async function GET() {
  const user = await requireModule("quotes");

  if (!user) {
    return NextResponse.json({ error: "Office access required" }, { status: 401 });
  }

  try {
    const quotes = await withDbRetry(() =>
      prisma.quote.findMany({
        orderBy: { createdAt: "desc" },
        include: quoteInclude,
      }),
    );

    return NextResponse.json({ quotes });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load quotes");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  const user = await requireModule("quotes");

  if (!user) {
    return NextResponse.json({ error: "Office access required" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    customerName?: string;
    customerPhone?: string;
    address?: string;
    kind?: string;
    items?: ItemPayload[];
  };
  const customerName = payload.customerName?.trim() ?? "";
  const address = payload.address?.trim() ?? "";
  const items = (payload.items ?? [])
    .map((item) => ({
      description: item.description?.trim() ?? "",
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
    }))
    .filter((item) => item.description);

  if (!customerName || !address) {
    return NextResponse.json({ error: "Add the customer and the address." }, { status: 400 });
  }

  if (!payload.kind || !isJobKind(payload.kind)) {
    return NextResponse.json({ error: "Choose a job type." }, { status: 400 });
  }

  const kind = payload.kind;

  if (items.length === 0 || items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitPrice) || item.unitPrice < 0)) {
    return NextResponse.json({ error: "Each line needs a description, a quantity, and a unit price." }, { status: 400 });
  }

  try {
    const quote = await withDbRetry(() =>
      prisma.quote.create({
        data: {
          customerName,
          customerPhone: payload.customerPhone?.trim() || null,
          address,
          kind,
          createdById: user.userId,
          items: {
            create: items,
          },
        },
        include: quoteInclude,
      }),
    );

    return NextResponse.json({ quote }, { status: 201 });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not save the quote");
    return NextResponse.json({ error: message }, { status });
  }
}
