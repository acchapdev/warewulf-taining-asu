# Warewulf 4 — self-paced course

A tutorial for taking over a Warewulf 4.x cluster implementation, written for
30–60 minute sessions, 3–4 days a week.

The lessons live in `tutorial/` as plain Markdown and are rendered by a small
Vite + React app in `src/`.

## Run it

```bash
npm run dev      # the preview pane shows the course
npm run build    # type-check and build
```

Progress is stored in the browser (localStorage), so it survives reloads on the
same machine.

### Run it in Docker

The image builds the course and serves it with nginx, so nothing but Docker is
needed on the machine.

```bash
docker compose up --build -d      # then open http://localhost:8080
docker compose down               # stop it
```

Or without compose:

```bash
docker build -t warewulf-course .
docker run --rm -p 8080:80 warewulf-course
```

`docker-compose.yml` publishes port 8080; change `"8080:80"` to `"80:80"` or
`"3000:80"` if you prefer another port. To rebuild after editing a lesson, run
`docker compose up --build -d` again.

For editing lessons with live reload instead:

```bash
docker compose --profile dev up dev   # http://localhost:5173
```

`tutorial/` and `src/` are bind-mounted, so saved changes show up immediately.
Progress is per browser and per port, so use the same port each time to keep
your checkmarks.

The build only needs `package.json`, `package-lock.json`, `index.html`,
`vite.config.ts`, `tsconfig*.json`, `src/`, `public/`, `tutorial/` and
`docker/nginx.conf`; everything else in the project folder is ignored.

## Publish on GitHub Pages

The site is fully static (the lessons are bundled into the JavaScript at build
time and navigation is hash-based), so GitHub can build and host it for free.
`.github/workflows/pages.yml` runs `npm ci && npm run build` and deploys `dist/`
on every push to `main` (or `master`).

### 1. Create the repository

On github.com: **New repository**, name it e.g. `warewulf-course`, choose
**Public**, and do not add a README, .gitignore or licence (the project has its
own). On a free account Pages only works for public repositories; private-repo
Pages needs GitHub Pro/Team. Nothing in this course is sensitive.

### 2. Upload the code

From the folder that contains `package.json`:

```bash
git init -b main
git add .
git commit -m "Warewulf 4 course"
git remote add origin https://github.com/<you>/warewulf-course.git
git push -u origin main
```

If you downloaded the files from the Files tab, check these first:

- `repos/` is a clone of upstream Warewulf with its own `.git` — not needed for
  the site and it would be committed as a broken embedded repo. `.gitignore`
  excludes it; if your download has no `.gitignore`, delete `repos/` before
  committing (or run `git rm -r --cached repos`).
- `node_modules/` and `dist/` must not be committed either (also in
  `.gitignore`).
- The workflow file lives in a dot-folder, `.github/workflows/pages.yml`, which
  a file download may skip. If it is missing, create it on GitHub with
  **Add file → Create new file**, type `.github/workflows/pages.yml` as the
  name, and paste the contents from this project.

`git ls-files | wc -l` should show roughly 40 files and well under 1 MB.

### 3. Turn on Pages

Repository **Settings → Pages → Build and deployment → Source: GitHub
Actions**. Do not pick "Deploy from a branch". Do this before the first run,
or the workflow stops at `configure-pages` with "Get Pages site failed" (see
*If the workflow fails* below).

### 4. First deploy

The push from step 2 already starts the workflow; watch it under the
**Actions** tab (or run it by hand: **Deploy to GitHub Pages → Run workflow**).
It takes about a minute, then the site is at:

```
https://<you>.github.io/warewulf-course/
```

### Updating the site

```bash
git add -A
git commit -m "Clarify lesson 6"
git push
```

The site rebuilds and redeploys automatically. Editing `tutorial/*.md` is
enough; no rebuild locally.

### Things to know

- `vite.config.ts` sets `base: "./"`, so the build uses relative paths and works
  unchanged at `/<repo>/`, at the root of a custom domain, and in the Docker
  image. Renaming the repo or adding a custom domain (Settings → Pages → Custom
  domain) needs no config change.
- Progress checkmarks live in the browser's localStorage per origin, so
  progress on `github.io` is separate from `localhost:8080` and `localhost:5173`.
- No secrets or tokens are needed; the workflow uses the built-in
  `GITHUB_TOKEN` via the `pages` and `id-token` permissions.

### If the workflow fails

**`Get Pages site failed. Please verify that the repository has Pages enabled
and configured to build using GitHub Actions`** (from `actions/configure-pages`)

The build itself succeeded (`npm ci`, `npm run build`, `dist/` produced) — the
workflow only stopped because the repository has no Pages site yet. GitHub does
not create one for you, and the workflow's token is not allowed to create it.

Fix, once per repository:

1. **Settings → Pages**
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
   (If you see a "GitHub Pages" template picker, just click **Configure** /
   **Save** — the workflow file already exists, so do not commit the template.)
3. Go to **Actions → Deploy to GitHub Pages → Run workflow** (branch `main`).

The `deploy` job then runs and the site is live at
`https://<you>.github.io/<repo>/`. Every later push deploys on its own.

If the **Source** dropdown is greyed out or says Pages is disabled for the
organisation, an org admin has to allow Pages for the repo (Settings → Pages,
or the org's Pages policy).

## Layout

```
tutorial/             the course content (one Markdown file per lesson)
  00-start-here.md
  01-how-warewulf-works.md ... 15-takeover-checklist.md
  90-cheatsheet.md, 91-glossary.md
  92-lab-vagrant.md, 93-lab-macbook.md
src/                  the reader app
labs/vagrant/         copy of the upstream Warewulf Vagrant lab (Linux + KVM)
repos/warewulf/       upstream source, cloned for reference (not part of the course)
```

## Lab paths

| Path | Needs | Use for |
|------|-------|---------|
| A — two spare PCs | 2 wired x86_64 machines | everything, including real PXE |
| B — one spare PC | Linux + KVM + Vagrant (`labs/vagrant`) | everything, including IPMI |
| C — MacBook | UTM, one Linux VM | everything except the PXE boot |

See `tutorial/02-lab-setup.md`.

## Adding or editing a lesson

Each file in `tutorial/` starts with frontmatter:

```markdown
---
title: Lesson title
part: Core
minutes: 45
order: 4
---
```

`order` controls the sequence; `part` groups lessons in the sidebar. New files
are picked up automatically.
