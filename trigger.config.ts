import { defineConfig } from "@trigger.dev/sdk/v3";

export default defineConfig({
  project: "REPLACE_WITH_TRIGGER_PROJECT_ID",
  runtime: "node",
  dirs: ["./src/trigger"],
  maxDuration: 600,
});
