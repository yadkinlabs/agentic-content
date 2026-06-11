import { z } from "zod";

// --- Video Meme ---

export const VideoMemeBriefSchema = z.object({
  type: z.literal("video_meme"),
  concept: z.string().min(1),
  style: z.string().optional(),
  voice_id: z.string().optional(),
  duration_seconds: z.number().int().min(3).max(30).default(8),
});

export type VideoMemeBrief = z.infer<typeof VideoMemeBriefSchema>;

// --- Job estimate contract ---

export interface StepEstimate {
  step: string;
  provider: string;
  estimatedCostCents: number;
}

export interface JobEstimate {
  jobId: string;
  steps: StepEstimate[];
  estimatedTotalCents: number;
  markupPct: number;
  expiresAt: string; // ISO 8601
}

// --- Job brief union (extend as templates are added) ---

export const JobBriefSchema = z.discriminatedUnion("type", [VideoMemeBriefSchema]);
export type JobBrief = z.infer<typeof JobBriefSchema>;

// --- Pipeline payload (passed to Trigger.dev) ---

export interface PipelinePayload {
  jobId: string;
  type: string;
  brief: JobBrief;
}
