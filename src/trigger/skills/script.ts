import { task } from "@trigger.dev/sdk/v3";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import type { JobBrief } from "@/jobs/types";

const anthropic = new Anthropic();

interface ScriptOutput {
  top_meme_text: string;
  bottom_meme_text: string;
  voiceover: string;
  footage_prompts: string[];
  animation_prompts: string[];
  duration_seconds: number;
}

export const scriptSkill = task({
  id: "skill-script",
  retry: { maxAttempts: 2 },

  run: async ({ jobId, brief }: { jobId: string; brief: JobBrief }): Promise<ScriptOutput> => {
    await prisma.jobStep.create({
      data: { jobId, step: "script", status: "RUNNING", startedAt: new Date() },
    });

    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: `You are a video meme scriptwriter. Return only valid JSON matching this schema:
{
  "top_meme_text": string,
  "bottom_meme_text": string,
  "voiceover": string (1–2 sentences),
  "footage_prompts": string[] (2–4 image prompts),
  "animation_prompts": string[] (one per footage prompt),
  "duration_seconds": number
}`,
      messages: [{ role: "user", content: `Create a video meme script for: ${JSON.stringify(brief)}` }],
    });

    const raw = msg.content[0].type === "text" ? msg.content[0].text : "";
    const output: ScriptOutput = JSON.parse(raw);

    await prisma.jobStep.updateMany({
      where: { jobId, step: "script" },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
