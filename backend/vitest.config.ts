import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./src/__tests__/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/server.ts", // só listen e inicio do cron
        "src/prisma/**", // schema e migrations, n tem codigo executado
        "src/__tests__/**",
        "src/services/**", // evolution, email. estão mockadas entao mediria pelo mock
        "src/jobs/**", // cron mockado também
        "src/lib/**", // singleton do prisma mockado tb
        "src/scripts/**", // scripts de terminal (criar studio), não fazem parte da API
      ],
    },
  },
});
