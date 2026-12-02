import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Tests import routed frontend modules; resolve the router to the
    // frontend's installed copy so every importer shares one instance.
    alias: {
      "react-router": fileURLToPath(new URL("./frontend/node_modules/react-router", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
