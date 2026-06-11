import { NextRequest, NextResponse } from "next/server";
import { requireInternalAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// GET /api/jobs/:jobId — status + artifacts
export async function GET(req: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  try {
    requireInternalAuth(req);
    const { jobId } = await params;

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: { steps: { orderBy: { createdAt: "asc" } } },
    });

    if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json(job);
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
  }
}
