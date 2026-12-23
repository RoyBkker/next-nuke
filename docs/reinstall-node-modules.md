---
title: "Delete node_modules and reinstall in a Next.js project"
sidebarTitle: "Reinstall packages"
description: "Delete installed packages and the .next folder in a Next.js project, then run one clean install with your package manager."
---

Use `--full` when dependencies are the problem, for example after a failed install or a branch switch that changed the lockfile. It deletes `.next` and every `node_modules` folder in scope, then runs one install:

```bash
npx next-nuke --full
```

To also clear Turborepo's cache and rebuild afterwards, combine the flags:

```bash
npx next-nuke --full --turbo --build
```

## How it picks the package manager

`next-nuke` looks for a lockfile in the current directory, then in each parent directory, and runs the install where it finds one. It stops below your home directory. Above a project, it uses only a workspace root (`workspaces` in `package.json`, or `packages` in `pnpm-workspace.yaml`), because an install in any other folder would not restore the project's packages.

| Lockfile | Command |
| --- | --- |
| `pnpm-lock.yaml` | `pnpm install` |
| `package-lock.json`, `npm-shrinkwrap.json` | `npm install` |
| `yarn.lock` | `yarn install` |
| `bun.lock`, `bun.lockb` | `bun install` |

## When it refuses to run

`--full` exits with code 1 and deletes nothing in these cases:

- It finds no lockfile. Run it from a project that has one.
- One directory has lockfiles of two package managers. Remove the one you do not use.
- You combine it with `--cache`. Use one of the two.
- The package manager does not run. `next-nuke` tries `pnpm --version`, for example, before it deletes anything.
- There is no Next.js app to work on.
- You run it inside a project that the workspace lockfile above it does not list. An install there would not bring the project's packages back.

`--full` also works when `.next` and `node_modules` are already gone. Run it from a Next.js project or the workspace root, and it goes straight to the install. From any other folder, it needs at least one `.next` folder in scope.

## Nested projects

`--full` deletes every `node_modules` folder in scope, but it runs one install. Before it asks for confirmation, `next-nuke` names each folder that this install does not restore, such as an example app outside the workspace. Run an install there too.

A `yarn.lock` from Yarn 1 and a `bun.lockb` do not list the workspace members in a readable way. With those two, `next-nuke` cannot tell which projects are outside the workspace, so it does not warn or refuse.

Do not run `--full` while another install is running in the same project. `next-nuke` does not check for one.
