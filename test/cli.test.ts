import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { build } from "tsup";

const repo = path.resolve(import.meta.dirname, "..");

let outDir: string;
let cli: string;
let root: string;
let bin: string;

// Built under node_modules so the bundle can resolve its dependencies.
beforeAll(async () => {
  outDir = mkdtempSync(path.join(repo, "node_modules", ".next-nuke-cli-"));
  writeFileSync(path.join(outDir, "package.json"), JSON.stringify({ type: "module" }));
  await build({
    config: false,
    entry: [path.join(repo, "src/index.ts")],
    outDir: path.join(outDir, "dist"),
    format: ["esm"],
    platform: "node",
    target: "node20",
    silent: true,
  });
  cli = path.join(outDir, "dist/index.js");
  // A stand-in for npm, so that --full never downloads anything.
  bin = path.join(outDir, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "npm"), '#!/bin/sh\necho "fake npm $*"\n[ "$1" = --version ] && [ -n "$FAKE_NPM_SIGNAL" ] && kill -s "$FAKE_NPM_SIGNAL" $PPID\n[ "$1" = install ] && exit "${FAKE_NPM_INSTALL_EXIT:-0}"\nexit 0\n', { mode: 0o755 });
}, 30_000);

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "next-nuke-cli-"));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function addApp(name: string): string {
  const dir = path.join(root, "apps", name);
  mkdirSync(path.join(dir, ".next"), { recursive: true });
  writeFileSync(path.join(dir, "next.config.js"), "module.exports = {}");
  writeFileSync(path.join(dir, ".next/BUILD_ID"), "abc");
  return path.join(dir, ".next");
}

/** A Next.js project whose `.next` folder is already gone. */
function addUnbuiltApp(name: string): void {
  const dir = path.join(root, "apps", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), '{"dependencies":{"next":"16.0.0"}}');
}

function addFolder(...segments: string[]): string {
  const dir = path.join(root, ...segments);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "file"), "abc");
  return dir;
}

/** `input` makes stdin a pipe, as it is for an agent or CI job. */
function run(...args: string[]) {
  return runIn(root, args);
}

function runIn(dir: string, args: string[], env: NodeJS.ProcessEnv = {}, cwd = repo) {
  return spawnSync(process.execPath, [cli, dir, ...args], {
    cwd,
    input: "",
    env: {
      ...process.env,
      NO_COLOR: "1",
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      ...env,
    },
    encoding: "utf8",
    timeout: 10_000,
  });
}

describe("without a terminal", () => {
  it("--dry-run prints a plan for every app and deletes nothing", () => {
    const builds = [addApp("a"), addApp("b")];

    const result = run("--dry-run");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(path.join("apps", "a", ".next"));
    expect(result.stdout).toContain(path.join("apps", "b", ".next"));
    expect(result.stdout).toContain("Dry run");
    expect(builds.map((b) => existsSync(b))).toEqual([true, true]);
  });

  it.each([
    ["two apps", ["a", "b"]],
    ["one app", ["a"]],
  ])("fails without --yes or --dry-run (%s)", (_, names) => {
    const builds = names.map(addApp);

    const result = run();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("nothing was deleted");
    expect(result.stderr).toContain("--dry-run");
    expect(result.stderr).toContain("--yes");
    expect(builds.every((b) => existsSync(b))).toBe(true);
  });

  it("--yes deletes every app", () => {
    const builds = [addApp("a"), addApp("b")];

    const result = run("--yes");

    expect(result.status).toBe(0);
    expect(builds.map((b) => existsSync(b))).toEqual([false, false]);
  });

  it("--yes --exclude keeps the excluded app", () => {
    const builds = [addApp("a"), addApp("b")];

    const result = run("--yes", "--exclude", "apps/b");

    expect(result.status).toBe(0);
    expect(builds.map((b) => existsSync(b))).toEqual([false, true]);
  });

  it("exits 0 when there is nothing to clean", () => {
    const result = run();

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("No .next to clean");
  });
});

describe("when no .next folder exists", () => {
  beforeEach(() => {
    writeFileSync(path.join(root, "package.json"), '{"private":true,"workspaces":["apps/*"]}');
    writeFileSync(path.join(root, "package-lock.json"), '{"lockfileVersion":3,"packages":{}}');
  });

  it("--turbo still deletes every .turbo folder", () => {
    addUnbuiltApp("web");
    const caches = [addFolder(".turbo"), addFolder("apps", "web", ".turbo")];

    const result = run("--turbo", "--yes");

    expect(result.status).toBe(0);
    expect(caches.map((c) => existsSync(c))).toEqual([false, false]);
  });

  it("--full still deletes node_modules and reinstalls", () => {
    addUnbuiltApp("web");
    const stale = path.join(addFolder("node_modules"), "file");

    const result = run("--full", "--yes");

    expect(result.status).toBe(0);
    expect(existsSync(stale)).toBe(false);
    expect(result.stdout).toContain("fake npm install");
  });

  it("--full reinstalls when node_modules is gone too", () => {
    addUnbuiltApp("web");

    const result = run("--full", "--yes");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("fake npm install");
  });

  it("--full --dry-run does not reinstall", () => {
    addUnbuiltApp("web");

    const result = run("--full", "--dry-run");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Will reinstall");
    expect(result.stdout).not.toContain("fake npm");
  });

  it("--turbo works in a pnpm workspace", () => {
    writeFileSync(path.join(root, "package.json"), '{"private":true}');
    writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [apps/*]");
    addUnbuiltApp("web");
    const cache = addFolder(".turbo");

    expect(run("--turbo", "--yes").status).toBe(0);
    expect(existsSync(cache)).toBe(false);
  });

  it("--turbo works when packages is a quoted key", () => {
    writeFileSync(path.join(root, "package.json"), '{"private":true}');
    writeFileSync(path.join(root, "pnpm-workspace.yaml"), '"packages":\n  - apps/*\n');
    addUnbuiltApp("web");
    const cache = addFolder(".turbo");

    run("--turbo", "--yes");

    expect(existsSync(cache)).toBe(false);
  });

  it("--turbo works when the scan root is the app", () => {
    writeFileSync(path.join(root, "package.json"), '{"dependencies":{"next":"16.0.0"}}');
    const cache = addFolder(".turbo");

    expect(run("--turbo", "--yes").status).toBe(0);
    expect(existsSync(cache)).toBe(false);
  });

  it.each([
    ["--turbo", 0],
    ["--full", 1],
  ])("%s leaves a project without Next.js alone", (flag, status) => {
    writeFileSync(path.join(root, "package.json"), '{"dependencies":{"vite":"7.0.0"}}');
    addUnbuiltApp("next-example");
    const folders = [addFolder(".turbo"), addFolder("node_modules")];

    const result = run(flag, "--yes");

    expect(result.status).toBe(status);
    expect(folders.every((f) => existsSync(f))).toBe(true);
  });

  it("--turbo does nothing when --exclude covers every app", () => {
    addUnbuiltApp("web");
    const cache = addFolder(".turbo");

    const result = run("--turbo", "--yes", "--exclude", "apps/web");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("excluded");
    expect(existsSync(cache)).toBe(true);
  });

  it("--turbo still counts an app that --exclude does not cover", () => {
    const kept = addApp("a");
    addUnbuiltApp("b");
    const cache = addFolder(".turbo");

    const result = run("--turbo", "--yes", "--exclude", "apps/a");

    expect(result.status).toBe(0);
    expect(existsSync(kept)).toBe(true);
    expect(existsSync(cache)).toBe(false);
  });

  it.each([
    ["a pnpm-workspace.yaml that holds only settings", '{"dependencies":{"vite":"7.0.0"}}', "saveExact: true\n"],
    ["an empty workspaces list", '{"workspaces":[],"dependencies":{"vite":"7.0.0"}}', null],
  ])("%s does not make the folder a workspace", (_name, pkg, pnpmConfig) => {
    writeFileSync(path.join(root, "package.json"), pkg);
    if (pnpmConfig) writeFileSync(path.join(root, "pnpm-workspace.yaml"), pnpmConfig);
    addUnbuiltApp("next-example");
    const cache = addFolder(".turbo");

    expect(run("--turbo", "--yes").stdout).toContain("No .next to clean");
    expect(existsSync(cache)).toBe(true);
  });

  it("--turbo works in a workspace that uses the object form", () => {
    writeFileSync(path.join(root, "package.json"), '{"workspaces":{"packages":["apps/*"]}}');
    addUnbuiltApp("web");
    const cache = addFolder(".turbo");

    expect(run("--turbo", "--yes").status).toBe(0);
    expect(existsSync(cache)).toBe(false);
  });

  it("a run without --turbo or --full ignores the app", () => {
    addApp("a");
    addUnbuiltApp("b");

    expect(run("--dry-run").stdout).toContain("Found 1 Next.js app ");
    expect(run("--dry-run", "--exclude", "apps/b").stdout).not.toContain("Excluded");
    expect(run("--yes", "--exclude", "apps/a").stdout).toContain("Nothing to do");
  });

  it("without a terminal, --turbo needs --yes", () => {
    addUnbuiltApp("web");
    const cache = addFolder(".turbo");

    expect(run("--turbo").status).toBe(1);
    expect(existsSync(cache)).toBe(true);
  });
});

it("--cache does not follow a symlinked .next out of the project", () => {
  addUnbuiltApp("web");
  const outside = mkdtempSync(path.join(tmpdir(), "next-nuke-outside-"));
  mkdirSync(path.join(outside, "cache"));
  symlinkSync(outside, path.join(root, "apps", "web", ".next"), "dir");

  const result = run("--cache", "--yes");

  expect(result.status).toBe(0);
  expect(existsSync(path.join(outside, "cache"))).toBe(true);
  rmSync(outside, { recursive: true, force: true });
});

it("lists apps in the order their .next folders are found", () => {
  writeFileSync(path.join(root, "package.json"), '{"dependencies":{"next":"16.0.0"}}');
  addFolder(".next");
  addFolder(".examples/demo/.next");
  writeFileSync(path.join(root, ".examples/demo/package.json"), '{"dependencies":{"next":"16.0.0"}}');

  const { stdout } = run("--dry-run");

  expect(stdout.indexOf(".examples/demo/.next")).toBeGreaterThan(-1);
  expect(stdout.indexOf(".examples/demo/.next")).toBeLessThan(stdout.lastIndexOf(" .next"));
});

describe("never touches folders outside the project", () => {
  it("--cache does not follow a symlinked .next/dev", () => {
    const outside = mkdtempSync(path.join(tmpdir(), "next-nuke-outside-"));
    mkdirSync(path.join(outside, "cache"));
    symlinkSync(outside, path.join(addApp("web"), "dev"));

    run("--cache", "--yes");

    expect(existsSync(path.join(outside, "cache"))).toBe(true);
    rmSync(outside, { recursive: true });
  });

  it("refuses a symlink to the home folder", () => {
    addApp("web");
    const link = path.join(outDir, "home-link");
    symlinkSync(root, link);

    const result = runIn(link, ["--dry-run"], { HOME: root, USERPROFILE: root });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("home directory");
    rmSync(link);
  });

  it("--full does not use a lockfile in the home folder", () => {
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    addApp("web");
    const modules = addFolder("apps/web/node_modules");

    const result = runIn(path.join(root, "apps/web"), ["--full", "--yes"], {
      HOME: root,
      USERPROFILE: root,
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no lockfile found");
    expect(existsSync(modules)).toBe(true);
  });

  it.each(["apps/web/", "./apps/web", "./apps/web/"])("--exclude %s keeps the app", (pattern) => {
    const builds = [addApp("web"), addApp("docs")];

    run("--yes", "--exclude", pattern);

    expect(builds.map((b) => existsSync(b))).toEqual([true, false]);
  });

  it("--exclude accepts a path as typed from the current directory", () => {
    const builds = [addApp("web"), addApp("docs")];

    runIn("apps", ["--yes", "--exclude", "apps/web"], {}, root);

    expect(builds.map((b) => existsSync(b))).toEqual([true, false]);
  });

  it("warns when --exclude matches no app", () => {
    addApp("web");

    expect(run("--dry-run", "--exclude", "apps/wbe").stdout).toContain("apps/wbe matches no");
    expect(run("--dry-run", "--exclude", "apps/web").stdout).not.toContain("matches no");
  });

  it.each([
    ["path", ["", "--yes"]],
    ["--exclude", [".", "--yes", "--exclude", ""]],
  ])("refuses an empty %s, as an unset variable gives", (_name, [dir, ...args]) => {
    const build = addApp("web");

    const result = runIn(dir!, args, {}, root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("empty");
    expect(existsSync(build)).toBe(true);
  });
});

describe("does the work or says why not", () => {
  function addRootScripts(scripts: object): void {
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ workspaces: ["apps/*"], scripts }),
    );
    writeFileSync(path.join(root, "package-lock.json"), "{}");
  }

  it("--full keeps node_modules when the package manager can't run", () => {
    addApp("web");
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    const modules = addFolder("node_modules");

    const result = runIn(root, ["--full", "--yes"], { PATH: root });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("npm");
    expect(existsSync(modules)).toBe(true);
  });

  it("--full --dry-run does not start the package manager", () => {
    addApp("web");
    writeFileSync(path.join(root, "package-lock.json"), "{}");

    expect(runIn(root, ["--full", "--dry-run"], { PATH: root }).status).toBe(0);
  });

  it.each([
    ["two lockfiles", { build: "next build" }, "multiple lockfiles"],
    ["no build script", {}, "no build script"],
  ])("--build fails with the reason when there are %s", (name, scripts, reason) => {
    addRootScripts(scripts);
    if (name === "two lockfiles") writeFileSync(path.join(root, "yarn.lock"), "");
    addApp("web");

    const result = run("--build", "--yes");

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(reason);
  });

  it.skipIf(process.getuid?.() === 0)("reports folders it can't read", () => {
    addApp("web");
    const locked = addFolder("apps/locked");
    chmodSync(locked, 0);

    const partial = run("--dry-run");
    const whole = runIn(locked, ["--yes"]);
    chmodSync(locked, 0o755);

    expect(partial.stdout).toContain(path.join("apps", "locked"));
    expect(partial.status).toBe(0);
    expect(whole.stderr).toContain("Can't read");
    expect(whole.status).toBe(1);
  });

  it("reads a package.json that starts with a byte order mark", () => {
    const build = addFolder(".next");
    writeFileSync(path.join(root, "package.json"), '\uFEFF{"dependencies":{"next":"16.0.0"}}');

    run("--yes");

    expect(existsSync(build)).toBe(false);
  });

  it.each([
    ["INT", 130],
    ["TERM", 143],
  ])("SIG%s stops before the install", (signal, code) => {
    addApp("web");
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    addFolder("node_modules");

    const result = runIn(root, ["--full", "--yes"], { FAKE_NPM_SIGNAL: signal });

    expect(result.status).toBe(code);
    expect(result.stdout).not.toContain("fake npm install");
  });

  it("--build runs when there is no .next folder", () => {
    addRootScripts({ build: "next build" });
    addUnbuiltApp("web");

    const result = run("--build", "--yes");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("fake npm run build");
  });

  it("skips the build when the install fails", () => {
    addRootScripts({ build: "next build" });
    addApp("web");

    const result = runIn(root, ["--full", "--build", "--yes"], { FAKE_NPM_INSTALL_EXIT: "3" });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("exited with code 3");
    expect(result.stdout).not.toContain("fake npm run build");
  });

  it("refuses a second path instead of ignoring it", () => {
    const build = addApp("web");

    const result = run("other-folder", "--yes");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("other-folder");
    expect(existsSync(build)).toBe(true);
  });

  it("cleans a folder whose name starts with two dots", () => {
    const build = addFolder("..web/.next");
    writeFileSync(path.join(root, "..web/next.config.js"), "");

    expect(run("--yes").status).toBe(0);
    expect(existsSync(build)).toBe(false);
  });

  it("finds an app that only has next.config.mts", () => {
    const build = addFolder(".next");
    writeFileSync(path.join(root, "next.config.mts"), "export default {}");

    run("--yes");

    expect(existsSync(build)).toBe(false);
  });

  it("finishes the work when the reader closes the pipe", async () => {
    const builds = Array.from({ length: 30 }, (_, i) => addApp(`app-${i}`));
    const child = spawn(process.execPath, [cli, root, "--yes"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdout.destroy();
    const [code] = await once(child, "close");

    expect(stderr).toBe("");
    expect(code).toBe(0);
    expect(builds.some((b) => existsSync(b))).toBe(false);
  });
});

describe("tells what it leaves behind", () => {
  it("--turbo keeps the Remote Cache settings", () => {
    addApp("web");
    const cache = addFolder(".turbo/cache");
    const config = path.join(root, ".turbo/config.json");
    writeFileSync(config, '{"teamId":"team_1"}');

    run("--turbo", "--yes");

    expect(existsSync(config)).toBe(true);
    expect(existsSync(cache)).toBe(false);
  });

  it("names a .turbo folder above the scan root", () => {
    addApp("web");
    addFolder(".turbo/cache");

    const result = runIn(path.join(root, "apps/web"), ["--turbo", "--dry-run"]);

    expect(result.stdout).toContain("--turbo from");
  });

  it("--full ignores the lockfile of a parent that is not a workspace", () => {
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    const modules = addFolder("work/shop/node_modules");
    writeFileSync(path.join(root, "work/shop/package.json"), '{"dependencies":{"next":"16.0.0"}}');

    const result = runIn(path.join(root, "work/shop"), ["--full", "--yes"]);

    expect(result.status).toBe(1);
    expect(existsSync(modules)).toBe(true);
  });

  it("--full names a nested project that the install does not restore", () => {
    addApp("web");
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    addFolder("vendor/tool/node_modules");
    writeFileSync(path.join(root, "vendor/tool/yarn.lock"), "");
    writeFileSync(path.join(root, "vendor/tool/package.json"), "{}");

    expect(run("--full", "--dry-run").stdout).toContain(`does not restore node_modules in ${path.join("vendor", "tool")}.`);
  });

  describe("--full below an npm workspace root", () => {
    const next = '{"dependencies":{"next":"16.0.0"}}';

    beforeEach(() => {
      writeFileSync(path.join(root, "package.json"), '{"workspaces":["apps/*"]}');
      writeFileSync(path.join(root, "package-lock.json"), '{"packages":{"apps/web":{}}}');
    });

    it.each([
      ["apps/web", 0],
      ["examples/demo", 1],
    ])("in %s exits %i", (project, status) => {
      const modules = addFolder(project, "node_modules");
      writeFileSync(path.join(root, project, "package.json"), next);

      const result = runIn(path.join(root, project), ["--full", "--yes"]);

      expect(result.status).toBe(status);
      expect(existsSync(modules)).toBe(status === 1);
    });

    it("names only the project that is not a member", () => {
      for (const project of ["apps/web", "examples/demo"]) {
        addFolder(project, "node_modules");
        writeFileSync(path.join(root, project, "package.json"), next);
      }

      expect(run("--full", "--dry-run").stdout).toContain(
        `does not restore node_modules in ${path.join("examples", "demo")}.`,
      );
    });
  });

  it("--full refuses a folder of projects whose parent is not a workspace", () => {
    writeFileSync(path.join(root, "package.json"), "{}");
    writeFileSync(path.join(root, "package-lock.json"), "{}");
    const modules = addFolder("examples/one/node_modules");
    writeFileSync(path.join(root, "examples/one/package.json"), '{"dependencies":{"next":"16.0.0"}}');
    addFolder("examples/one/.next");

    const result = runIn(path.join(root, "examples"), ["--full", "--yes"]);

    expect(result.status).toBe(1);
    expect(existsSync(modules)).toBe(true);
  });

  it("--exclude . skips only the current directory", () => {
    const builds = [addApp("web"), addApp("example.com")];

    runIn(root, ["--yes", "--exclude", "."], {}, path.join(root, "apps/web"));

    expect(builds.map((b) => existsSync(b))).toEqual([true, false]);
  });

  it("--exclude does not match the name of the scan root", () => {
    const build = addFolder("docs-site/.next");
    writeFileSync(path.join(root, "docs-site/next.config.js"), "");

    runIn(path.join(root, "docs-site"), ["--yes", "--exclude", "docs"]);

    expect(existsSync(build)).toBe(false);
  });

  it("--turbo says why a .turbo folder stays", () => {
    addUnbuiltApp("web");
    addFolder(".turbo/cache");

    expect(run("--turbo", "--yes").stdout).toContain(".turbo stays");
  });

  it("--exclude accepts an absolute path", () => {
    const builds = [addApp("web"), addApp("docs")];

    run("--yes", "--exclude", path.join(root, "apps/web"));

    expect(builds.map((b) => existsSync(b))).toEqual([true, false]);
  });

  it.each(["--full", "--build"])("%s fails when there is no app to work on", (flag) => {
    writeFileSync(path.join(root, "package-lock.json"), "{}");

    expect(run(flag, "--yes").status).toBe(1);
  });

  it.runIf(process.platform === "darwin")("refuses home through the data volume path", () => {
    const result = runIn(path.join("/System/Volumes/Data", homedir()), ["--dry-run"]);

    expect(result.stderr).toContain("Refusing to run");
  });

  it.skipIf(process.platform === "win32")("explains a current directory that is gone", () => {
    const script = `mkdir gone && cd gone && rmdir ../gone && "${process.execPath}" "${cli}" --dry-run`;
    const result = spawnSync("sh", ["-c", script], { cwd: root, encoding: "utf8" });

    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain("Unexpected error");
  });
});
