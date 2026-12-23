---
title: "Clear the Next.js cache"
sidebarTitle: "Clear the cache"
description: "Delete the .next folder or only its cache when a Next.js app serves an old build, fails with stale errors, or fills your disk."
---

Next.js writes its build output and caches to the `.next` folder. Delete that folder when an app serves an old build, when a build fails with errors that do not match your code, or when `.next` takes up too much disk space. Next.js creates it again on the next `next dev` or `next build`.

Stop `next dev` for an app before you clean it.

## Delete the whole .next folder

Run `next-nuke` in the app or at the monorepo root. It lists each `.next` folder with its size and asks before it deletes anything:

```bash
npx next-nuke
```

## See what would be deleted

`--dry-run` prints the folders and their sizes and deletes nothing:

```bash
npx next-nuke --dry-run
```

## Clear only the cache and keep the build

`--cache` deletes `.next/cache`. On Next.js 16 and later it also deletes `.next/dev/cache`, where `next dev` keeps its cache. The compiled build stays in place, so `next start` still works:

```bash
npx next-nuke --cache
```

## Clean another directory

Pass a path to clean a project without changing directory:

```bash
npx next-nuke ./apps/web
```

## Clean and rebuild in one command

`--build` runs the `build` script of the `package.json` next to your lockfile after the cleanup, or straight away when there is nothing to clean:

```bash
npx next-nuke --build
```
