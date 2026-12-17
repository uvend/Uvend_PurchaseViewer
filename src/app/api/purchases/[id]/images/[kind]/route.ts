import { NextResponse } from "next/server";
import { seesCompanyPurchases } from "@/lib/access";
import { getAccess } from "@/lib/session-access";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{
    id: string;
    kind: string;
  }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const access = await getAccess();

  if (!access.user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id, kind } = await context.params;

  if (kind !== "slip" && kind !== "item" && kind !== "ocr") {
    return NextResponse.json({ error: "Unknown image type" }, { status: 400 });
  }

  const purchase = await prisma.purchase.findUnique({
    where: {
      id,
    },
    select: {
      slipImageBytes: true,
      slipImageMimeType: true,
      slipImageName: true,
      itemImageBytes: true,
      itemImageMimeType: true,
      itemImageName: true,
      ocrImageBytes: true,
      ocrImageMimeType: true,
      ocrImageName: true,
      userId: true,
    },
  });

  if (!purchase) {
    return NextResponse.json({ error: "Purchase not found" }, { status: 404 });
  }

  if (!seesCompanyPurchases(access.tier, access.modules) && purchase.userId !== access.user.userId) {
    return NextResponse.json({ error: "Office access required" }, { status: 401 });
  }

  const image =
    kind === "slip"
      ? {
          bytes: purchase.slipImageBytes,
          mimeType: purchase.slipImageMimeType,
          fileName: purchase.slipImageName,
        }
      : kind === "item"
        ? {
            bytes: purchase.itemImageBytes,
            mimeType: purchase.itemImageMimeType,
            fileName: purchase.itemImageName,
          }
        : {
            bytes: purchase.ocrImageBytes,
            mimeType: purchase.ocrImageMimeType,
            fileName: purchase.ocrImageName,
          };

  if (!image.bytes || !image.mimeType || !image.fileName) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  return new Response(image.bytes, {
    headers: {
      "Content-Disposition": `inline; filename="${image.fileName}"`,
      "Content-Type": image.mimeType,
    },
  });
}
