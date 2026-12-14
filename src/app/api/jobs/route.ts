import { NextResponse } from "next/server";
import { requireOffice, requireUser } from "@/lib/auth";
import { isOfficeRole } from "@/lib/roles";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { busyMessage, conflictingJob } from "@/lib/job-booking";
import { checkDrive } from "@/lib/travel-time";
import { readJobSchedule } from "@/lib/job-schedule";
import { prisma } from "@/lib/prisma";

const personSelect = {
  id: true,
  name: true,
  username: true,
};

const jobListInclude = {
  assignedBy: {
    select: personSelect,
  },
  assignedUser: {
    select: personSelect,
  },
  notes: {
    select: {
      id: true,
    },
  },
  invoices: {
    select: {
      id: true,
    },
  },
};

export async function GET(request: Request) {
  const user = await requireUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const mine = new URL(request.url).searchParams.get("mine") === "1";

  try {
    const jobs = await withDbRetry(() =>
      prisma.job.findMany({
        where: mine || !isOfficeRole(user.role) ? { assignedUserId: user.userId } : undefined,
        orderBy: {
          updatedAt: "desc",
        },
        include: jobListInclude,
      }),
    );

    return NextResponse.json({ jobs });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load jobs");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  const office = await requireOffice();

  if (!office) {
    return NextResponse.json({ error: "Office access required" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    title: string;
    customerName: string;
    customerPhone?: string;
    customerEmail?: string;
    address: string;
    status?: "TODO" | "ACTIVE" | "COMPLETE";
    kind?: string;
    meterNumber?: string;
    secondMeterNumber?: string;
    assignedById?: string;
    assignedUserId?: string;
    startsAt?: string;
    endsAt?: string;
    bufferMinutes?: number | string;
  };
  const schedule = readJobSchedule(payload);

  if ("error" in schedule) {
    return NextResponse.json({ error: schedule.error }, { status: 400 });
  }

  if (!payload.title?.trim() || !payload.customerName?.trim() || !payload.address?.trim()) {
    return NextResponse.json(
      { error: "Title, customer name, and address are required" },
      { status: 400 },
    );
  }

  try {
    const clash = await conflictingJob(
      schedule.assignedUserId,
      schedule.startsAt,
      schedule.endsAt,
      schedule.bufferMinutes,
    );

    if (clash) {
      return NextResponse.json({ error: busyMessage(clash) }, { status: 409 });
    }

    const drive = await checkDrive({
      address: payload.address.trim(),
      assignedUserId: schedule.assignedUserId,
      startsAt: schedule.startsAt,
      endsAt: schedule.endsAt,
    });

    if (!drive.ok) {
      return NextResponse.json({ error: drive.error }, { status: drive.status });
    }

    const job = await withDbRetry(() => prisma.job.create({
      data: {
        title: payload.title.trim(),
        customerName: payload.customerName.trim(),
        customerPhone: payload.customerPhone?.trim() || null,
        customerEmail: payload.customerEmail?.trim() || null,
        address: payload.address.trim(),
        latitude: drive.latitude,
        longitude: drive.longitude,
        status: payload.status ?? "TODO",
        kind: schedule.kind,
        meterNumber: schedule.meterNumber,
        secondMeterNumber: schedule.secondMeterNumber,
        assignedById: schedule.assignedById,
        assignedUserId: schedule.assignedUserId,
        startsAt: schedule.startsAt,
        endsAt: schedule.endsAt,
        bufferMinutes: schedule.bufferMinutes,
      },
      include: jobListInclude,
    }));

    return NextResponse.json({ job, travelNote: drive.travelNote }, { status: 201 });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create job");
    return NextResponse.json({ error: message }, { status });
  }
}
