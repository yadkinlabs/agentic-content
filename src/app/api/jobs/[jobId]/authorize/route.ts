import { NextRequest, NextResponse } from "next/server";
import { requireInternalAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tasks } from "@trigger.dev/sdk/v3";
import { pipeline } from "@/trigger/pipeline";

// POST /api/jobs/:jobId/authorize — agent accepts estimate, pipeline starts
export async function POST(req: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  try {
    requireInternalAuth(req);
    const { jobId } = await params;

    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (job.status !== "ESTIMATED") {
      return NextResponse.json({ error: `Job is ${job.status}, not ESTIMATED` }, { status: 409 });
    }

    // Check estimate hasn't expired
    const estimate = job.estimate as { expiresAt: string } | null;
    if (estimate && new Date(estimate.expiresAt) < new Date()) {
      return NextResponse.json({ error: "Estimate expired — resubmit job" }, { status: 410 });
    }

    await prisma.job.update({ where: { id: jobId }, data: { status: "AUTHORIZED" } });

    const handle = await tasks.trigger(pipeline.id, {
      jobId,
      type: job.type,
      brief: job.brief,
    });

    return NextResponse.json({ jobId, triggerId: handle.id, status: "AUTHORIZED" });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
  }
}
