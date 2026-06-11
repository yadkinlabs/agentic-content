import { task, runs } from "@trigger.dev/sdk/v3";
import { prisma } from "@/lib/prisma";
import type { PipelinePayload } from "@/jobs/types";
import { scriptSkill } from "./skills/script";
import { footageSkill } from "./skills/footage";
import { voiceSkill } from "./skills/voice";
import { animationSkill } from "./skills/animation";
import { videoProductionSkill } from "./skills/video-production";

export const pipeline = task({
  id: "content-pipeline",
  retry: { maxAttempts: 1 },

  run: async (payload: PipelinePayload) => {
    const { jobId } = payload;

    await prisma.job.update({ where: { id: jobId }, data: { status: "RUNNING" } });

    try {
      // Steps run sequentially; each passes its output to the next.
      // Swap for parallel where steps are independent (e.g. voice + footage).

      const scriptOut = await runs.triggerAndWait(scriptSkill.id, { jobId, brief: payload.brief });
      const footageVoiceOut = await Promise.all([
        runs.triggerAndWait(footageSkill.id, { jobId, script: scriptOut.output }),
        runs.triggerAndWait(voiceSkill.id,   { jobId, script: scriptOut.output }),
      ]);

      const animationOut = await runs.triggerAndWait(animationSkill.id, {
        jobId,
        footage: footageVoiceOut[0].output,
      });

      const finalOut = await runs.triggerAndWait(videoProductionSkill.id, {
        jobId,
        footage: animationOut.output,
        voice: footageVoiceOut[1].output,
        script: scriptOut.output,
      });

      await prisma.job.update({
        where: { id: jobId },
        data: { status: "COMPLETE", artifacts: finalOut.output },
      });

      return { jobId, status: "COMPLETE", artifacts: finalOut.output };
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
