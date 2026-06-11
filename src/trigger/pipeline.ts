import { task } from "@trigger.dev/sdk/v3";
import { prisma } from "@/lib/prisma";
import type { PipelinePayload } from "@/jobs/types";
import { scriptSkill } from "./skills/script";
import { footageSkill } from "./skills/footage";
import { voiceSkill } from "./skills/voice";
import { animationSkill } from "./skills/animation";
import { videoProductionSkill } from "./skills/video-production";

function unwrap<T>(result: { ok: boolean; output?: T; error?: unknown }, step: string): T {
  if (!result.ok) throw new Error(`Step ${step} failed: ${JSON.stringify(result.error)}`);
  return result.output as T;
}

export const pipeline = task({
  id: "content-pipeline",
  retry: { maxAttempts: 1 },

  run: async (payload: PipelinePayload) => {
    const { jobId } = payload;

    await prisma.job.update({ where: { id: jobId }, data: { status: "RUNNING" } });

    try {
      const scriptOut = unwrap(
        await scriptSkill.triggerAndWait({ jobId, brief: payload.brief }),
        "script"
      );

      const [footageOut, voiceOut] = await Promise.all([
        footageSkill.triggerAndWait({ jobId, script: scriptOut }).then((r) => unwrap(r, "footage")),
        voiceSkill.triggerAndWait({ jobId, script: scriptOut }).then((r) => unwrap(r, "voice")),
      ]);

      const animationOut = unwrap(
        await animationSkill.triggerAndWait({ jobId, footage: footageOut, script: scriptOut }),
        "animation"
      );

      const finalOut = unwrap(
        await videoProductionSkill.triggerAndWait({
          jobId,
          footage: animationOut,
          voice: voiceOut,
          script: scriptOut,
        }),
        "video_production"
      );

      await prisma.job.update({
        where: { id: jobId },
        data: { status: "COMPLETE", artifacts: finalOut as unknown as object },
      });

      return { jobId, status: "COMPLETE", artifacts: finalOut };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await prisma.job.update({
        where: { id: jobId },
        data: { status: "FAILED", errorMsg: message },
      });
      throw err;
    }
  },
});
