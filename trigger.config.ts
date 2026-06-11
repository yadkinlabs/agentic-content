import { defineConfig } from "@trigger.dev/sdk/v3";

export default defineConfig({
  project: "REPLACE_WITH_TRIGGER_PROJECT_ID",
  runtime: "node",
  dirs: ["./src/trigger"],
  maxDuration: 600,
  // ffmpeg-static bundles a binary, but Trigger.dev managed cloud also
  // supports installing system packages for cases where the static build
  // doesn't cover a codec or platform:
  // build: { extensions: [aptGet({ packages: ["ffmpeg"] })] },
});
