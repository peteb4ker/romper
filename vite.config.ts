import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import autoprefixer from "autoprefixer";
import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

// The app's version, for the About dialog: the same package.json
// version the packaged app reports through app.getVersion()
const appVersion: string = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf8"),
).version;

// Tightens the Content-Security-Policy in the *production* index.html while
// leaving the dev CSP (which must allow the Vite HMR websocket) untouched.
// The dev `connect-src ws://localhost:*` is removed from packaged builds and
// `base-uri` / `frame-ancestors` / `object-src` are added.
//
// The built page is served from app://romper (electron/main/appProtocol.ts),
// so `'self'` is that origin alone: the page's own scripts, styles, fonts
// and images. `file:` URLs are another origin and match nothing here
// (GHSA-378q-8jmr-34x8). `blob:` covers the workers the page makes from its
// own code, and `data:` the images it inlines.
function hardenProductionCsp(): Plugin {
  const productionCsp = [
    "default-src 'self'",
    "script-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "font-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");

  return {
    name: "romper-harden-production-csp",
    transformIndexHtml: {
      handler(html, ctx) {
        // ctx.server is only defined during `vite` dev serve; in `vite build`
        // it is undefined, which is exactly when we want the hardened CSP.
        if (ctx.server) {
          return html;
        }
        return html.replace(
          /<meta\s+http-equiv="Content-Security-Policy"[^>]*\/?>/i,
          `<meta http-equiv="Content-Security-Policy" content="${productionCsp}" />`,
        );
      },
      order: "post",
    },
  };
}

// Centralized Vite config for all packages (renderer, shared, etc)
export default defineConfig({
  base: "./",
  build: {
    emptyOutDir: true,
    outDir: "dist/renderer",
  },
  css: {
    postcss: {
      plugins: [autoprefixer()],
    },
  },
  // Builds only: under Vitest the About tests set the version themselves
  define: process.env.VITEST
    ? {}
    : { "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion) },
  plugins: [react(), tailwindcss(), hardenProductionCsp()],
  resolve: {
    alias: {
      "@romper/app": path.resolve(__dirname, "app"),
      "@romper/electron": path.resolve(__dirname, "electron"),
      "@romper/shared": path.resolve(__dirname, "shared"),
    },
  },
  root: ".",
  server: {
    strictPort: true,
    watch: {
      ignored: [
        "**/coverage/**",
        "**/node_modules/**",
        "**/dist/**",
        "**/out/**",
        // Nested worktrees under this checkout. Anchored to __dirname so a
        // checkout that is itself inside a worktrees/ dir still watches its
        // own files.
        path.resolve(__dirname, "worktrees") + "/**",
        path.resolve(__dirname, ".claude/worktrees") + "/**",
        // npm run dev's userData, which Electron writes to while it runs
        path.resolve(__dirname, ".romper-dev") + "/**",
      ],
    },
  },
  test: (() => {
    const isIntegration = process.env.VITEST_MODE === "integration";
    const isCI = process.env.CI === "true";
    return {
      coverage: {
        all: !isIntegration, // true for unit tests, false for integration
        enabled: true,
        exclude: [
          "**/*.d.ts",
          "app/renderer/styles/**",
          "**/__tests__/**",
          "**/test-utils/**",
          "**/*.test.*",
          "**/*Mock*.tsx",
          "**/*Mock*.ts",
          // Test infrastructure (mocks, factories, fixtures, helpers). These
          // are imported by tests so v8 instruments them, but they are not
          // production code and were dragging the reported coverage down —
          // e.g. tests/mocks/electron/electronAPI.ts isn't matched by the
          // *Mock* patterns above (the word lives in the dir, not the name).
          "tests/**",
        ],
        include: [
          "app/renderer/**/*.ts",
          "app/renderer/**/*.tsx",
          "shared/**/*.ts",
          "electron/**/*.ts",
        ],
        provider: "v8",
        reporter: ["json", "html", "text-summary", "lcov"],
        reportOnFailure: true,
        reportsDirectory: isIntegration
          ? "./coverage/integration"
          : "./coverage/unit",
        // Only enforce thresholds for unit tests; integration tests cover
        // a small subset of files and will naturally have lower percentages.
        // Re-baselined for Vitest 4's rewritten v8 coverage (AST-aware
        // remapping counts branches/statements differently than Vitest 3 —
        // the old 85/85 gate went permanently red the day the migration
        // landed). Set just below current main (84.75 st / 77.99 br /
        // 82.36 fn / 85.47 ln) so the gate catches regressions; ratchet
        // these up as coverage grows.
        thresholds: isIntegration
          ? undefined
          : {
              branches: 77,
              functions: 82,
              lines: 85,
              statements: 84,
            },
      },
      // Bundle the icon library into one file, as vitest.config.fast.ts
      // does (#597), so tests resolve icons the same way in both configs.
      deps: {
        optimizer: {
          client: { enabled: true, include: ["@phosphor-icons/react"] },
        },
      },
      environment: isIntegration ? "node" : "jsdom",
      exclude: [
        "node_modules",
        "dist",
        "out",
        "worktrees",
        "**/.claude/worktrees/**",
        "**/*.e2e.test.{js,ts,jsx,tsx}",
        ...(isIntegration ? [] : ["**/*.integration.test.{js,ts,jsx,tsx}"]),
      ],
      // Faster test execution in CI
      hookTimeout: isCI ? 10000 : 15000,
      include: isIntegration
        ? ["**/*.integration.test.{js,ts,jsx,tsx}"]
        : ["**/*.test.{js,ts,jsx,tsx}"],
      // Performance optimizations
      maxWorkers: isCI ? 8 : 2,
      // As in vitest.config.fast.ts: no mock leaks into the next test
      mockReset: true,
      pool: "threads",
      // Optimized reporters for CI
      reporter: isCI ? ["dot"] : ["verbose"],
      // Integration tests close every database connection when a test's
      // body ends, before its afterEach hooks delete temp stores (Windows
      // can't delete an open database file). See tests/integration/support.
      runner: isIntegration
        ? "./tests/integration/support/runner.ts"
        : undefined,
      // Shuffle each file's tests, so one that leans on another fails. The
      // run prints its seed; repeat it with --sequence.seed=<seed>
      sequence: { shuffle: { files: false, tests: true } },
      setupFiles: isIntegration
        ? ["./vitest.setup.ts", "./tests/integration/support/setup.ts"]
        : ["./vitest.setup.ts"],
      testTimeout: isCI ? 15000 : 30000,
    };
  })(),
  worker: {
    format: "es",
  },
});
