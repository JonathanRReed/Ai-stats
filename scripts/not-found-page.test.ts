import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

describe("not-found page", () => {
  let fixtureDirectory = "";
  let notFoundHtml = "";

  beforeAll(async () => {
    // Astro moves assets from .astro with rename(), so the output must share
    // the project's filesystem even when the system temp directory does not.
    const projectRoot = fileURLToPath(new URL("../", import.meta.url));
    const temporaryRoot = join(projectRoot, ".tmp");
    await mkdir(temporaryRoot, { recursive: true });
    fixtureDirectory = await mkdtemp(join(temporaryRoot, "ai-stats-404-"));
    const sourceDirectory = join(fixtureDirectory, "src");
    const pages = join(sourceDirectory, "pages");
    await mkdir(pages, { recursive: true });
    await symlink(join(projectRoot, "src/pages/404.astro"), join(pages, "404.astro"));
    const config = join(fixtureDirectory, "astro.config.mjs");
    await writeFile(config, `import project from "../../astro.config.mjs";
// This page shows no data, so the test needs neither the saved copy nor its key.
export default { ...project, integrations: project.integrations.filter(({ name }) => name !== "site-data"),
  srcDir: ${JSON.stringify(relative(projectRoot, sourceDirectory))} };`);
    const outputDirectory = join(fixtureDirectory, "dist");
    const build = Bun.spawn(
      ["bun", "--bun", "run", "astro", "build",
        "--config", relative(projectRoot, config), "--outDir", outputDirectory],
      {
        cwd: projectRoot,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [exitCode, stdout, stderr] = await Promise.all([
      build.exited,
      new Response(build.stdout).text(),
      new Response(build.stderr).text(),
    ]);

    expect(
      exitCode,
      `Astro build failed.\nstdout:\n${stdout}\nstderr:\n${stderr}`,
    ).toBe(0);

    notFoundHtml = await readFile(join(outputDirectory, "404.html"), "utf8");
  }, 60_000);

  afterAll(async () => {
    if (fixtureDirectory) {
      await rm(fixtureDirectory, { recursive: true, force: true });
    }
  });

  test("builds a dedicated noindex recovery page for unknown URLs", () => {
    expect(notFoundHtml).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(notFoundHtml.match(/<h1\b/gi)).toHaveLength(1);
    expect(notFoundHtml).toContain('href="/"');
    expect(notFoundHtml).toContain('href="/compare"');
  });
});
