---
title: "Clear the Next.js cache with next-nuke"
sidebarTitle: "Quickstart"
description: "next-nuke finds and deletes .next build and cache folders in Next.js apps and monorepos. Preview first, then clean."
---

`next-nuke` is a command-line tool that finds the `.next` folders in your project, shows how much space they use, and deletes the ones you confirm. It needs Node.js 20 or later.

Preview what it would delete:

```bash
npx next-nuke --dry-run
```

Then clean:

```bash
npx next-nuke
```

## Find your problem

| Problem | Command | Guide |
| --- | --- | --- |
| The app serves an old build | `npx next-nuke` | [Clear the Next.js cache](/clear-nextjs-cache) |
| Turborepo brings the old build back | `npx next-nuke --turbo` | [Fix a stale Turborepo build](/turborepo-stale-build) |
| `.next` takes up too much disk space | `npx next-nuke --cache` | [Clear only the cache](/clear-nextjs-cache) |
| Dependencies are broken | `npx next-nuke --full` | [Reinstall node_modules](/reinstall-node-modules) |

`--full` deletes every `node_modules` folder in scope and reinstalls, so use it only when dependencies are the cause.

For a repo with several apps, see [Clean Next.js apps in a monorepo](/monorepos). To run it from a script or a coding agent, see [CI, scripts, and AI agents](/ci-and-ai-agents). The [CLI reference](/cli-reference) lists every option.
