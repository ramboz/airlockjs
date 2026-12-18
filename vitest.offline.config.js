// 071-56: the offline replay run. Every test file loads the network guard (test/helpers/offline-guard.js);
// a request that is not served from a recorded fixture or a static repo file fails the test.
// Run: AIRLOCK_REAL_CHROMIUM=1 npx vitest run <files> --config vitest.offline.config.js
import { defineConfig, configDefaults } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/.claude/worktrees/**", "rig/out/**", "test/oracle-ga4.test.js"],
    env: { AIRLOCK_OFFLINE: "1" },
    setupFiles: ["./test/helpers/offline-setup.js"],
  },
});
