---
title: Overlays
part: Core
minutes: 45
order: 6
---

# Overlays

**Goal:** add a file to a running cluster without touching the image, and
understand which overlay a file should live in.

## What an overlay is

An overlay is a directory with a `rootfs/` inside — exactly like an image, but
tiny, and layered **on top of** the image at boot:

```
/usr/share/warewulf/overlays/issue/
└── rootfs/
    └── etc/
        └── issue.ww
```

Overlays are the primary mechanism for adding functionality in Warewulf. Even
core behaviour — hostname, network config, fstab, SSH keys, the init script — is
implemented as overlays.

## Two kinds of overlay: system and runtime

| | System overlay | Runtime overlay |
|---|---|---|
| Applied | at boot, with the image | at boot **and** every 60 s by `wwclient` |
| Rebuilt | `wwctl overlay build` | `wwctl overlay build` |
| Use for | things needed to boot | things you want to change without rebooting |

Each node gets two built archives:

```
/var/lib/warewulf/provision/overlays/n1/__SYSTEM__.img.gz
/var/lib/warewulf/provision/overlays/n1/__RUNTIME__.img.gz
```

Assign them on a profile (usually `default`) or a node:

```bash
sudo wwctl profile set -y default \
  --system-overlays="wwinit,wwclient,fstab,hostname,ssh.host_keys,systemd.netname,NetworkManager" \
  --runtime-overlays="hosts,ssh.authorized_keys"
```

Overlays from multiple profiles are appended, in order. Later overlays win if
two ship the same path.

## The overlays you get for free

| Overlay | Does |
|---------|------|
| `wwinit` | pre-init script: loopback, BMC, SELinux relabel, then hands to systemd |
| `wwclient` | installs the `wwclient` agent and its systemd service |
| `fstab` | generates `/etc/fstab` from the node's `fstab` resource |
| `hostname` | sets the hostname from the node name |
| `hosts` | generates `/etc/hosts` from all nodes in the registry |
| `ssh.host_keys` | installs the cluster host keys from `/etc/warewulf/keys/` |
| `ssh.authorized_keys` | installs root's authorized keys |
| `systemd.netname`, `udev.netname` | names NICs by MAC address |
| `NetworkManager`, `ifcfg`, `ifupdown`, `wicked`, `netplan` | network config per distro |
| `resolv` | `/etc/resolv.conf` from `DNS*` nettags |
| `issue` | login banner |
| `syncuser` | merges server users/groups into `/etc/passwd` |
| `ignition` | partitions and filesystems on local disks (lesson 9) |
| `localtime` | `/etc/localtime` from the `localtime` tag |
| `debug` | `tstruct.md.ww`: every template variable, rendered for a node |

## Distribution vs site overlays

- **Distribution** overlays ship with Warewulf, in `/usr/share/warewulf/overlays/`.
- **Site** overlays are yours, in `/var/lib/warewulf/overlays/`.

A site overlay **completely shadows** a distribution overlay of the same name —
there is no per-file merge. When you edit a distribution overlay with `wwctl`,
it silently creates a site copy for you. That is the intended workflow, but it
has a long-term cost: your copy stops receiving upstream fixes.

```bash
wwctl overlay list              # SITE column shows which ones are yours
wwctl overlay list --all        # every file in every overlay
wwctl overlay list --path       # where they live on disk
```

If `SITE` is `true` for an overlay you never meant to customise, you are
shadowing it. Delete the site copy (`wwctl overlay delete <name>` only ever
deletes site overlays) to get the distribution version back.

## Working with overlays

```bash
# create an empty site overlay
sudo wwctl overlay create motd

# import a file from the server, creating parent dirs
sudo wwctl overlay import --parents motd /etc/motd

# edit a file in $EDITOR (creates the site overlay if needed)
sudo wwctl overlay edit motd /etc/motd

# look at a file
wwctl overlay show motd /etc/motd

# permissions are copied from the server; fix them if needed
sudo wwctl overlay chown motd /etc/motd root root
sudo wwctl overlay chmod motd /etc/motd 0644

# delete a file, or the whole site overlay
sudo wwctl overlay delete motd /etc/motd
sudo wwctl overlay delete motd
```

## Templates inside overlays

A file ending in `.ww` is a **template**: it is rendered per node and the `.ww`
is dropped, so `etc/motd.ww` becomes `/etc/motd`.

```bash
wwctl overlay show motd /etc/motd.ww --render=n1     # what n1 would get
wwctl overlay info motd etc/motd.ww                  # variables it uses (4.6.5+)
```

Templates are lesson 7. For now, know that `--render=<node>` is how you test
without booting anything.

## Building

```bash
sudo wwctl overlay build            # all nodes
sudo wwctl overlay build n1         # one node
```

`autobuild overlays: true` in `warewulf.conf` makes the server rebuild when it
notices a change, but it is not perfect — **rebuild explicitly after any change**
and make it a habit.

To push a rebuilt runtime overlay to a running node immediately:

```bash
sudo wwctl overlay build
sudo wwctl ssh n1 systemctl reload wwclient      # otherwise wait 60 s
```

## Where overlays are applied

Everything in an overlay lands at `/` on the node. Two special hook directories
let an overlay run scripts during boot:

- `/warewulf/wwinit.d/` — runs in the initramfs before the image is switched
  into place. Scripts run in lexical order; a non-zero exit stops the boot.
- `/warewulf/init.d/` — runs in the final root filesystem, before `init`.

## Three rules that will save you

1. **You cannot delete a file with an overlay.** Overlays only add or replace.
2. **Never target `/bin`, `/sbin`, `/lib` or `/lib64`.** On modern distros these
   are symlinks into `/usr`; an overlay that creates a real directory there
   replaces the symlink and breaks the system — classically as a two-stage
   (dracut) boot failing at `switch_root`. Use `/usr/bin`, `/usr/lib64`, ...
3. **Overlay files carry the server's ownership and mode.** Check with
   `wwctl overlay show` and fix with `chown`/`chmod`.

## Lab

1. Create a site overlay and a static file:

```bash
sudo wwctl overlay create motd
sudo wwctl overlay edit motd /etc/motd
```

   Put a line in it. Then add `motd` to the runtime overlays:

```bash
sudo wwctl profile set -y default --runtime-overlays="hosts,ssh.authorized_keys,motd"
sudo wwctl overlay build n1
```

2. Inspect the built archive without booting anything:

```bash
sudo ls -l /var/lib/warewulf/provision/overlays/n1/
sudo zcat /var/lib/warewulf/provision/overlays/n1/__RUNTIME__.img.gz | cpio -t
```

   You should see `etc/motd` in the listing.

3. Now shadow a distribution overlay on purpose: `sudo wwctl overlay edit issue
   /etc/issue.ww`, change the text, and run `wwctl overlay list`. Note `issue`
   now shows `SITE = true`. Delete it again with `sudo wwctl overlay delete issue`
   and confirm the distribution version is back.

## Check yourself

<details><summary>You add a line to <code>/etc/hosts.ww</code> and rebuild. The node does not change. Why?</summary>

Either `hosts` is not in the node's runtime overlays, or the node has not
re-fetched it yet (60 s interval — `wwctl ssh n1 systemctl reload wwclient`), or
the overlay build failed and you did not notice.
</details>

<details><summary>Why does editing a distribution overlay matter long-term?</summary>

Because the site copy shadows the distribution overlay completely. When a
Warewulf upgrade fixes or extends that overlay, your copy hides the change. Keep
site copies small and deliberate; prefer a new overlay of your own where you can.
</details>

## Going deeper

- Overlays: <https://warewulf.org/docs/v4.6.x/overlays/overlays.html>
- Templates: <https://warewulf.org/docs/v4.6.x/overlays/templates.html>
