---
title: Day-2 operations
part: Operating
minutes: 45
order: 13
---

# Day-2 operations

**Goal:** the routine tasks you will do weekly — and the ones that will page you
at 2 a.m.

## The daily loop

```bash
wwctl node status                 # who booted, who is stuck
wwctl node list                   # sanity: every node has an image and an address
systemctl status warewulfd dhcpd tftp nfs-server
df -h /var/lib/warewulf           # images and built overlays eat disk
journalctl -u warewulfd --since today | grep -i -E 'error|warn'
```

## Adding a node

```bash
sudo wwctl node add n5 --ipaddr=10.0.2.5 --netdev=eth0 --hwaddr=52:54:00:00:00:05
sudo wwctl node set n5 --tagadd cpus=8 --tagadd realmemory=15000
sudo wwctl overlay build n5
# then PXE boot it
```

If the node is already racked and you do not know its MAC, use
`--discoverable=true` (lesson 5) and clear it afterwards.

## Removing a node

```bash
sudo wwctl node delete n5
sudo wwctl overlay build          # rebuild the rest (hosts, slurm.conf, ...)
sudo wwctl clean                  # drop its leftover provisioned overlays
```

Anything that lists all nodes — `/etc/hosts`, `slurm.conf` — is regenerated from
the registry, so a delete propagates on the next overlay build.

## Changing a node

```bash
sudo wwctl node set n1 --tagadd role=gpu
sudo wwctl overlay build n1
sudo wwctl ssh n1 systemctl reload wwclient     # runtime overlays only
```

If the change is in the **system** overlay (network config, fstab, munge key),
the node needs a reboot: `wwctl power cycle n1`.

## Rolling out a new image

This is the operation you will do most often and the one most likely to take the
cluster down if you rush it.

**The safe pattern: canary first.**

```bash
# 1. build the new image under a NEW name
sudo wwctl image import --build docker://ghcr.io/warewulf/warewulf-rockylinux:9 rockylinux-9-2026-12

# 2. point ONE node at it
sudo wwctl node set n1 --image=rockylinux-9-2026-12
sudo wwctl overlay build n1
sudo wwctl power cycle n1

# 3. verify on the canary: login, slurmd, mounts, logs
wwctl ssh n1 'cat /etc/os-release; systemctl is-active slurmd; df -h /'

# 4. if good: point the profile at it and roll the rest in batches
sudo wwctl profile set -y default --image=rockylinux-9-2026-12
sudo wwctl overlay build
sudo wwctl power cycle n[2-10]      # a batch at a time, not the whole cluster
```

Why a new name instead of rebuilding in place: nodes fetch the image by name at
boot. Rebuilding `rockylinux-9` in place means the next node to reboot gets the
new image, whether you are ready or not. Keeping the old image around also gives
you a one-command rollback:

```bash
sudo wwctl profile set -y default --image=rockylinux-9
```

## Backups

What matters is small and text-shaped:

| Path | Why |
|------|-----|
| `/etc/warewulf/warewulf.conf` | server config |
| `/etc/warewulf/nodes.conf` | the node database — the single most valuable file |
| `/etc/warewulf/keys/` | cluster SSH host keys |
| `/etc/warewulf/ipxe/`, `/etc/warewulf/grub/` | boot script templates |
| `/etc/warewulf/tls/` | TLS cert and key |
| `/var/lib/warewulf/overlays/` | your site overlays |
| `/var/lib/warewulf/chroots/` | images (can be rebuilt, but slow) |

A cron job that tars the first six into a dated file is enough:

```bash
sudo tar czf /root/warewulf-backup-$(date +%F).tar.gz \
  /etc/warewulf /var/lib/warewulf/overlays
```

Test a restore once, on the lab. A backup you have never restored is a hope.

## Upgrading Warewulf

Upgrades change `warewulf.conf` and `nodes.conf` structure. Warewulf ships a tool
for it:

```bash
# 1. back up first (the tool also writes <name>-old files)
sudo cp -a /etc/warewulf /root/etc-warewulf-$(date +%F)

# 2. install the new RPM, then upgrade the config files
sudo wwctl upgrade config
sudo wwctl upgrade nodes --add-defaults --replace-overlays

# 3. inspect before committing
sudo wwctl upgrade config --output-path=-
sudo wwctl upgrade nodes --output-path=-

# 4. re-apply to the services and restart
sudo wwctl configure --all
sudo systemctl restart warewulfd

# 5. rebuild and reboot
sudo wwctl overlay build
```

Things that changed in recent upgrades and that you should check after one:

- **Per-service host overlays.** `wwctl configure` no longer applies a single
  `host` overlay; each service applies the overlays listed under it in
  `warewulf.conf` (`dhcp: overlays: dhcpd`, `tftp: overlays: tftproot`, ...).
  `wwctl upgrade config` adds these for you. If a service's config file stopped
  updating after an upgrade, this is why.
- **`wwctl container` → `wwctl image`** (4.6.0). Old runbooks and scripts break.
- **Distribution vs site overlays** (4.6.0). Check `wwctl overlay list` for
  shadowed overlays.
- **`warewulf-dracut`** must be updated *inside the image* and the initramfs
  rebuilt for two-stage boot fixes to apply.

## Housekeeping

```bash
wwctl clean            # OCI blob cache + overlays of deleted nodes
du -sh /var/lib/warewulf/chroots/* /var/lib/warewulf/provision/*
```

`wwctl clean` is safe: the image cache re-downloads on demand.

## Lab

1. Write and run the backup tarball command. Extract it somewhere and confirm
   `nodes.conf` is inside.
2. Create a copy of your image under a new name (`wwctl image copy rockylinux-9
   rockylinux-9-test`), point n1 at it, reboot, confirm, then roll back.
3. Run `wwctl upgrade config --output-path=-` and read the diff against your
   current `warewulf.conf`. (Even if you are not upgrading, this shows what the
   tool would change.)

## Check yourself

<details><summary>Why is rebuilding an image in place risky?</summary>

Because every node that boots afterwards silently gets the new image. You lose
the ability to canary and to roll back. Build under a new name, test on one node,
then move the profile.
</details>

<details><summary>What is the one file you cannot afford to lose?</summary>

`/etc/warewulf/nodes.conf` — the node registry: addresses, MACs, profiles, tags,
overlays, IPMI credentials, disk layout. Images and overlays can be rebuilt; the
registry is the cluster's memory.
</details>

## Going deeper

- Upgrading: <https://warewulf.org/docs/v4.6.x/server/upgrade.html>
- wwctl reference: <https://warewulf.org/docs/v4.6.x/server/wwctl.html>
