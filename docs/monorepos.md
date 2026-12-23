---
title: "Clean Next.js apps in a monorepo"
sidebarTitle: "Monorepos"
description: "Find and clean the .next folders of every Next.js app in a monorepo, or only the apps you choose."
---

`next-nuke` searches the current directory and everything below it for `.next` folders that belong to a Next.js project. A folder counts when a `next.config.*` file sits next to it, or when the `package.json` next to it depends on `next`.

## Clean every app

Run it at the repo root. With more than one app, you get a checklist where you choose the apps to clean:

```bash
npx next-nuke
```

`--yes` selects every app and skips the questions:

```bash
npx next-nuke --yes
```

## Clean one app

Pass the path of the app. `next-nuke` never looks above that directory, so the other apps stay as they are:

```bash
npx next-nuke apps/web
```

## Skip an app

`--exclude` skips each app whose path contains the text. A path from the current directory works too, such as `./apps/legacy/`. You can repeat the option:

```bash
npx next-nuke --yes --exclude apps/legacy --exclude apps/docs
```

`--exclude` applies to `.next` folders only. `--full` still deletes every `node_modules` folder in scope, and `--turbo` still deletes every `.turbo` folder, because the apps in a workspace share them. If you exclude every app, `next-nuke` deletes nothing. If a pattern matches no app, it prints a warning.

Put a pattern with `*` in quotes. Without them, your shell replaces it with several paths, and `next-nuke` accepts only one.
