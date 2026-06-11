import { task } from "@trigger.dev/sdk/v3";
import OpenAI from "openai";
import { uploadToR2 } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

const openai = new OpenAI();

interface FootageOutput {
  images: { prompt: string; r2Key: string; url: string }[];
}

export const footageSkill = task({
  id: "skill-footage",
  retry: { maxAttempts: 2 },

  run: async ({
    jobId,
    script,
  }: {
    jobId: string;
    script: { footage_prompts: string[] };
  }): Promise<FootageOutput> => {
    await prisma.jobStep.create({
      data: { jobId, step: "footage", status: "RUNNING", startedAt: new Date() },
    });

    const images: FootageOutput["images"] = [];

    for (const prompt of script.footage_prompts) {
      const response = await openai.images.generate({
        model: "gpt-image-1",
        prompt,
        size: "1024x1024",
        quality: "standard",
        response_format: "b64_json",
      });

      const b64 = response.data?.[0]?.b64_json ?? "";
      const buffer = Buffer.from(b64, "base64");
      const r2Key = `jobs/${jobId}/footage/${Date.now()}.png`;
      const url = await uploadToR2(r2Key, buffer, "image/png");
      images.push({ prompt, r2Key, url });
    }

    const output: FootageOutput = { images };
    await prisma.jobStep.updateMany({
      where: { jobId, step: "footage" },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
