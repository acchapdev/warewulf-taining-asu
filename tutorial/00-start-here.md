---
title: Start here
part: Orientation
minutes: 15
order: 0
---

# Start here

This is a self-paced course for taking over a **Warewulf 4.x** cluster provisioning
implementation. It assumes you are comfortable with Linux, networking and the
shell, but have never used Warewulf.

It is written for **30–60 minutes, 3–4 days a week**. Every lesson is sized to fit
in one sitting, and every lesson ends with something you actually do on a lab
machine — reading about Warewulf is not the same as operating it.

## What you will be able to do at the end

- Explain the full boot path of a Warewulf node and debug it at each stage.
- Build, modify and version OS images; write overlays and templates that
  generate per-node configuration.
- Add, configure and re-provision nodes; manage power and consoles over IPMI.
- Run a Slurm cluster on top of stateless Warewulf nodes, and know the traps.
- Do day-2 work: rolling image updates, backups, upgrades, troubleshooting.
- Walk into the real cluster and know what to read, what to ask, and what to
  leave alone until you understand it.

## The course

| # | Lesson | Time |
|---|--------|------|
| 1 | How Warewulf works | 30 min |
| 2 | Build your lab | 60 min |
| 3 | Install the server | 45 min |
| 4 | OS images | 45 min |
| 5 | Nodes, profiles and networks | 45 min |
| 6 | Overlays | 45 min |
| 7 | Templates | 60 min |
| 8 | First boot | 60 min |
| 9 | Storage and disks | 45 min |
| 10 | Power, BMC and IPMI | 30 min |
| 11 | Security | 45 min |
| 12 | Slurm on Warewulf | 60 min |
| 13 | Day-2 operations | 45 min |
| 14 | Troubleshooting | 45 min |
| 15 | Taking over the real cluster | 45 min |

Appendices: command cheat sheet, glossary, the official Vagrant lab, and
MacBook-only notes.

That is roughly 11 hours of lessons plus lab time. At three sessions a week you
will finish in about six weeks, and you will have a working cluster of your own
by the end of week two.

## Three rules

1. **Never learn on production.** Everything here runs on your own lab
   (two spare PCs, one spare PC, or your MacBook — see lesson 2).
2. **One thing at a time.** Warewulf touches DHCP, TFTP, HTTP and NFS. When
   something breaks, change one thing, rebuild, retry.
3. **Read the config, not just the CLI.** `wwctl` edits two YAML files:
   `/etc/warewulf/warewulf.conf` (server) and `/etc/warewulf/nodes.conf` (nodes).
   When a command surprises you, look at what it wrote.

## Version notes

Warewulf 4.x has moved fast. Things that changed recently and that you will see
in the wild:

- **4.6.0** renamed `wwctl container` to `wwctl image`. If the cluster you are
  taking over runs 4.5.x, expect `wwctl container import ...` in old runbooks.
  The concepts are identical.
- **4.6.0** split overlays into *distribution* overlays (shipped with Warewulf)
  and *site* overlays (yours). Editing a distribution overlay silently creates
  a site copy that shadows it.
- **4.6.5** added `wwctl overlay info`, which lists the template variables an
  overlay uses. Very handy; not present in older releases.
- **4.7.x** is the current series (4.7.2 at the time of writing). `wwctl overlay
  blame` and `wwctl check` exist in the development tree but are not in a
  release yet — do not count on them on the work cluster.

Commands in this course are written for 4.6/4.7. Where a command differs on
4.5, it is called out.

## Where the facts come from

Everything here is checked against the official documentation for 4.6/4.7
(`warewulf.org/docs`) and the upstream source. Each lesson ends with links to
the exact doc page if you want the primary source.

Now go to lesson 1.
