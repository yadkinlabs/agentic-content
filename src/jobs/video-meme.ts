import type { StepEstimate, VideoMemeBrief } from "./types";

const MARKUP_PCT = 30;

export function estimateVideoMeme(_brief: VideoMemeBrief): StepEstimate[] {
  return [
    { step: "script",           provider: "claude-sonnet-4-6", estimatedCostCents: 1  },
    { step: "footage",          provider: "gpt-image-1",       estimatedCostCents: 12 },
    { step: "voice",            provider: "elevenlabs",        estimatedCostCents: 1  },
    { step: "animation",        provider: "runway",            estimatedCostCents: 50 },
    { step: "video_production", provider: "modal",             estimatedCostCents: 1  },
  ];
}

export function applyMarkup(steps: StepEstimate[]): number {
  const base = steps.reduce((sum, s) => sum + s.estimatedCostCents, 0);
  return Math.ceil(base * (1 + MARKUP_PCT / 100));
}

export { MARKUP_PCT };
