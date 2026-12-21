---
title: Storage and disks
part: Operating
minutes: 45
order: 9
---

# Storage and disks

**Goal:** give nodes somewhere to put data that outlives a reboot — and know
where their RAM went.

## The stateless problem

A node's root filesystem is an initramfs in RAM. So:

- `/var/log` is in RAM. Logs are lost on reboot.
- `/tmp` is in RAM.
- Scratch space is in RAM — and competes with the OS image itself.
- Nothing you write to the node persists.

There are three answers, and real clusters use all three:

| Need | Answer |
|------|--------|
| Shared home, software, datasets | NFS from the head node (or a storage server) |
| Fast local scratch, swap, logs | A local disk, partitioned by Ignition |
| Small temporary files | tmpfs (the default, but sized by RAM) |

## NFS from the server

`warewulf.conf` already exports two paths:

```yaml
nfs:
  enabled: true
  systemd name: nfs-server
  overlays: nfsd
  export paths:
  - path: /home
    export options: rw,sync
  - path: /opt
    export options: ro,sync,no_root_squash
```

Add your own (e.g. `/scratch`, `/srv/data`), then:

```bash
sudo wwctl configure nfs          # rewrites /etc/exports, restarts nfs-server
exportfs -v                       # confirm what is exported
```

The node side is the **`fstab` resource**. It is structured YAML, so it is
edited with `wwctl node edit` (or `wwctl profile edit`) — not with `--flags`:

```bash
sudo wwctl profile edit default
```

```yaml
nodeprofiles:
  default:
    resources:
      fstab:
        - spec: warewulf:/home
          file: /home
          vfstype: nfs
          mntops: defaults,nofail
        - spec: warewulf:/opt
          file: /opt
          vfstype: nfs
          mntops: defaults,noauto,nofail,ro
```

The `fstab` overlay turns that into `/etc/fstab` at boot. Rebuild overlays and
reboot (or reload) to apply:

```bash
sudo wwctl overlay build n1
```

> `nofail` matters: without it, a node whose NFS server is down hangs at boot.

## Local disks with Ignition

Warewulf can partition and format local disks on every boot, using Ignition.
This is marked a *tech preview*, but it is widely used for scratch and swap.

Requirements: `ignition` and `gdisk` (or `gptfdisk`) installed **in the image**,
and the `ignition` overlay in the node's system overlays.

```bash
sudo wwctl image exec rockylinux-9 -- /usr/bin/dnf -y install ignition gdisk
```

Then describe the disk on the node or profile:

```bash
# a scratch partition on /dev/vda, formatted xfs, mounted at /scratch
sudo wwctl node set n1 \
  --diskname /dev/vda --diskwipe \
  --partname scratch --partcreate --partwipe --partnumber 1 \
  --fsname scratch --fsformat xfs --fspath /scratch

# plus a 1 GiB swap partition
sudo wwctl node set n1 \
  --diskname /dev/vda \
  --partname swap --partsize=1024 --partnumber 2 \
  --fsname swap --fsformat swap --fspath swap
```

How it behaves:

- Existing partitions and filesystems are **reused** by default. `--diskwipe`
  wipes the partition table; `--fswipe` wipes the filesystem. Use them
  deliberately — `--fswipe` on every boot means data loss on every reboot.
- `--partnumber` is recommended; Ignition can fail without it.
- Sizes are in MiB; the last partition takes the rest of the disk if no size is
  given.
- At boot, `ignition-disks-ww4.service` runs Ignition, then generated `.mount`
  units mount the filesystems.

Debugging: `journalctl -u ignition-ww4-disks.service` on the node, and look at
`/warewulf/ignition.json`.

> **How ASU does it (from the outgoing admin).** The Ignition path above is the
> official method and works well on Rocky Linux 9, but it is *not* what your
> site uses. Ignition has no packages for Rocky Linux 8, and a heterogeneous
> fleet makes declaring every disk statically in `nodes.conf` painful, so ASU
> provisions disks with a **custom script** instead. Learn Ignition anyway — it
> is the documented way and what upgrades will assume — then find the site's
> script on the production cluster, read it, and write down what it does
> (lesson 15).

## Where did my RAM go?

The image lives in memory. Whether that memory can be reclaimed depends on the
root filesystem type:

- `--root=initramfs` (single-stage default) → `ramfs`. **Pinned in RAM, never
  swappable.** A 4 GB image on a 4 GB node is a bad time.
- `--root=tmpfs` (two-stage dracut always uses this) → `tmpfs`. Pages can be
  swapped out.

So on nodes with large images and modest RAM:

```bash
wwctl profile set default --root=tmpfs     # switch to swappable root
# plus a swap partition as above
```

tmpfs is limited to 50% of RAM by default; the two-stage boot can change that
with the kernel argument `wwinit.tmpfs.size`.

## Logs

Because `/var/log` is in RAM, a node that crashes leaves no logs. For anything
production, forward logs off the node — `rsyslog` to a central server, or
`journald` with `ForwardToSyslog` and a remote sink. Put the config in an
overlay so it is identical on every node.

## Lab

1. Export `/scratch` from the head node and mount it on n1 via the `fstab`
   resource. Reboot n1 and confirm with `df -h /scratch`.
2. If PC 2 has a spare disk: install `ignition` and `gdisk` in the image, add a
   scratch partition, reboot, and confirm `/scratch` is a real local disk
   (`findmnt /scratch`).
3. On the node, run `df -h /` and `free -m`. Note how much RAM the image uses.
4. Set `--root=tmpfs` on the profile, rebuild, reboot, and compare `free -m`.

## Check yourself

<details><summary>Why is <code>nofail</code> important in the fstab resource?</summary>

Without it, a node whose NFS mount fails hangs at boot waiting for the mount.
With `nofail`, the node boots and the mount is simply absent.
</details>

<details><summary>You add swap to a node with the default single-stage boot. Does it free image memory?</summary>

No. The default root is `ramfs`, whose pages are pinned. Switch to
`--root=tmpfs` (or use the two-stage dracut boot, which always uses tmpfs) before
swap can reclaim image pages.
</details>

## Going deeper

- Provisioning disks: <https://warewulf.org/docs/v4.6.x/nodes/disks.html>
- Overlays (fstab, ignition): <https://warewulf.org/docs/v4.6.x/overlays/overlays.html>
