---
title: "Fix a stale Next.js build in a Turborepo"
sidebarTitle: "Stale Turborepo builds"
description: "Why Turborepo restores an old .next build after you delete it, and how to clear both together."
---

If you delete `.next` in a Turborepo and the old build comes back, Turborepo restored it from its cache. `turbo build` stores the files listed in a task's `outputs`, and a Next.js build task usually lists `.next/**`. When no input changed, Turborepo reports a cache hit and restores the stored `.next` folder instead of running `next build`.

## Delete .next and the Turborepo cache together

`--turbo` deletes every `.turbo` folder in scope along with the `.next` folders:

```bash
npx next-nuke --turbo
```

If you already deleted `.next`, run the same command from the workspace root. It deletes the `.turbo` folders that are left.

Run it from the workspace root in any case. Inside a single app, `next-nuke` does not reach the cache at the root, and it tells you so.

`turbo link` stores your Remote Cache settings in `.turbo/config.json`. When that file exists, `next-nuke` deletes only `.turbo/cache`, so the repo stays linked.

To skip the cache for one build without deleting anything, use Turborepo's own flag:

```bash
npx turbo build --force
```

## Remote cache

`next-nuke` deletes local folders only. If the repo uses a Turborepo remote cache, `turbo build` can still restore the old build from there. `turbo build --force` ignores existing cache entries, both local and remote.
