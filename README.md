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
