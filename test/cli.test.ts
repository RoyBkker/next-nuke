import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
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
  writeFileSync(path.join(bin, "npm"), '#!/bin/sh\necho "fake npm $*"\n', { mode: 0o755 });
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
  return spawnSync(process.execPath, [cli, root, ...args], {
    input: "",
    env: { ...process.env, NO_COLOR: "1", PATH: `${bin}${path.delimiter}${process.env.PATH}` },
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

  it("--turbo works when the scan root is the app", () => {
    writeFileSync(path.join(root, "package.json"), '{"dependencies":{"next":"16.0.0"}}');
    const cache = addFolder(".turbo");

    expect(run("--turbo", "--yes").status).toBe(0);
    expect(existsSync(cache)).toBe(false);
  });

  it.each(["--turbo", "--full"])("%s leaves a project without Next.js alone", (flag) => {
    writeFileSync(path.join(root, "package.json"), '{"dependencies":{"vite":"7.0.0"}}');
    addUnbuiltApp("next-example");
    const folders = [addFolder(".turbo"), addFolder("node_modules")];

    const result = run(flag, "--yes");

    expect(result.status).toBe(0);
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
