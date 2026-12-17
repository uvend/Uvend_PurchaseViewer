import { NextResponse } from "next/server";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { kindLabel } from "@/lib/job-schedule";
import { pdfFileName, renderQuote } from "@/lib/pdf";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/session-access";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireModule("quotes");

  if (!user) {
    return NextResponse.json({ error: "Office access required" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const quote = await withDbRetry(() =>
      prisma.quote.findUnique({
        where: { id },
        include: { items: { orderBy: { createdAt: "asc" } } },
      }),
    );

    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }

    const bytes = await renderQuote({
      number: quote.id.slice(-6).toUpperCase(),
      createdAt: quote.createdAt,
      customerName: quote.customerName,
      customerPhone: quote.customerPhone,
      address: quote.address,
      kind: kindLabel(quote.kind),
      items: quote.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    });

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdfFileName(quote.customerName, "quote")}"`,
      },
    });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not build the quote PDF");
    return NextResponse.json({ error: message }, { status });
  }
}
