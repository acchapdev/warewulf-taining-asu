---
title: How Warewulf works
part: Orientation
minutes: 30
order: 1
---

# How Warewulf works

**Goal:** a correct mental model of what Warewulf does and where every piece
lives, before you touch a command.

## The problem it solves

A normal cluster node is installed once, then drifts: a package here, a config
file there, a kernel update on half the nodes. Every node becomes a pet you have
to administer individually.

Warewulf does not install nodes at all. It **boots them straight into a
read-only OS image over the network**. Nothing is written to local disk. Reboot
a node and it comes back in exactly the state the server says it should be in.
That is *stateless provisioning*.

The consequences matter more than the definition:

- There is no per-node state to drift. Fix the image once, reboot 200 nodes.
- Nodes have no local OS to break. A bad node is fixed by rebooting it.
- Anything that must survive a reboot (logs, scratch, spool) has to live
  somewhere else — a local disk partition, NFS, or a log server. This is the
  single most common source of surprises for people new to Warewulf, and it
  comes back in lessons 9 and 12.

## The shape of a cluster

```
        external network (internet, staff, storage)
                        |
                 +------+-------+
                 |  head node   |   warewulfd, wwctl, dhcpd, tftp,
                 |  (wwctl)     |   nfs, slurmctld, ...
                 +------+-------+
                        |  provisioning network (isolated, e.g. 10.0.0.0/22)
        +---------------+---------------+
        |               |               |
     +--+--+         +--+--+         +--+--+
     | n1  |         | n2  |         | n3  |      stateless compute nodes
     +-----+         +-----+         +-----+      (PXE boot, no local OS)
```

The head node is *dual-homed*: one interface on the outside world, one on the
cluster network. Warewulf runs **DHCP on the cluster network only**. That is not
a preference — it is a hard requirement, because Warewulf's DHCP server will
happily answer any PXE client that can reach it.

## The moving parts

| Piece | What it is |
|-------|-----------|
| `warewulfd` | The server daemon. Serves kernels, images, overlays and iPXE scripts over HTTP on port **9873**, and tracks node boot status. |
| `wwctl` | The CLI. Edits `warewulf.conf` / `nodes.conf`, builds images and overlays, drives IPMI. |
| `dhcpd` | The host's ISC DHCP server, configured by Warewulf. Hands out addresses and the `next-server` pointer. |
| `tftp` | The host's TFTP server. Serves the iPXE (or GRUB) bootloader binary. |
| `nfs` | Optional. Exports `/home`, `/opt` and anything else you list to the nodes. |
| **image** | A directory tree (a chroot) of the OS the nodes run. Built into a compressed archive and shipped at boot. |
| **overlay** | A small tree of files and templates layered on top of the image, rendered *per node*. This is where all your configuration lives. |
| `wwclient` | A tiny agent on each node that re-fetches the runtime overlay every 60 s. |
| `nodes.conf` | The node database (YAML). Node names, MACs, IPs, profiles, tags, overlays, disks. |
| `warewulf.conf` | Server configuration (YAML). Network, DHCP range, TFTP, NFS, paths. |

The mental model that makes everything click:

> **`nodes.conf` is the database. Overlays are the configuration management.
> The image is the operating system.**

You do not log into nodes to configure them. You put data in `nodes.conf` and
write a template in an overlay that turns that data into a file.

## The boot sequence

This is the sequence you will debug for the rest of your career. Learn it now.

```
1. Node firmware (BIOS/UEFI) PXE boots.
2. DHCP request  -> dhcpd answers with an IP and "next-server = 10.0.0.1".
3. TFTP          -> fetches /warewulf/ipxe-snponly-x86_64.efi (iPXE).
4. iPXE starts, DHCPs again (it knows its own MAC now).
5. iPXE fetches  -> http://10.0.0.1:9873/ipxe/<hwaddr>  (a per-node script).
6. Script says:  -> fetch the kernel, the image, the system overlay,
                    the runtime overlay, all from port 9873.
7. Kernel boots with the image as its initramfs (root fs in RAM).
8. wwinit (from the wwinit overlay) runs before init: loopback, BMC,
   SELinux relabel, then hands over to systemd.
9. systemd starts services; wwclient starts and re-fetches the runtime
   overlay every 60 seconds.
```

Two variants you need to recognise:

- **Single-stage** (default): the bootloader (iPXE/GRUB) loads the whole OS
  image plus overlays as one big initramfs. Simple, but some firmware chokes on
  large images.
- **Two-stage** (dracut): a small dracut initramfs is loaded first, and the
  Linux kernel then downloads the full image. Often faster and more reliable.
  Enabled per node with the tag `IPXEMenuEntry=dracut` and requires the
  `warewulf-dracut` package inside the image.

## System vs runtime overlays

Two words you will use daily:

- **System overlay** — applied once, at boot, together with the image. Contains
  everything needed to come up: `wwinit`, `wwclient`, `fstab`, `hostname`,
  network config, SSH host keys.
- **Runtime overlay** — applied at boot *and* re-applied every 60 seconds by
  `wwclient`. Contains things you want to change without rebooting: `/etc/hosts`,
  `authorized_keys`, a Slurm config, a monitoring agent config.

If a change does not seem to take effect, the first question is always: *is that
file in the runtime overlay, and has it been rebuilt?*

## Where everything lives on the server

```
/etc/warewulf/warewulf.conf      server config (YAML)
/etc/warewulf/nodes.conf         node database (YAML)
/etc/warewulf/ipxe/              iPXE script templates
/etc/warewulf/grub/              GRUB script templates

/var/lib/warewulf/chroots/       images (each is a chroot: <name>/rootfs/)
/var/lib/warewulf/overlays/      your site overlays
/usr/share/warewulf/overlays/    distribution overlays (shipped with Warewulf)
/var/lib/warewulf/provision/     built artifacts: images and per-node overlays
/var/lib/tftpboot/warewulf/      bootloader binaries served by TFTP

/var/lib/warewulf/provision/overlays/<node>/__SYSTEM__.img.gz
/var/lib/warewulf/provision/overlays/<node>/__RUNTIME__.img.gz
```

## Check yourself

<details><summary>1. A user asks you to install a package on node n7. What do you actually do?</summary>

Add it to the image (`wwctl image exec <image> -- dnf -y install <pkg>`), which
rebuilds the image, then reboot n7. You never install on a running node — it
would be gone at the next reboot. If it were a config file, it would go in an
overlay instead.
</details>

<details><summary>2. Why must Warewulf's DHCP server never see your office network?</summary>

With the default template it answers PXE/DHCP requests for any client that can
reach it, and it hands out addresses from the cluster range plus a `next-server`
pointing at Warewulf. On a shared network it will fight the real DHCP server and
hand machines a boot pointer they cannot use.

`dhcp: template: static` (lesson 2) narrows it to the MACs in `nodes.conf`, so
it can safely coexist with other machines — but your own nodes would still be
racing the other DHCP server for their leases, so keep the provisioning network
isolated.
</details>

<details><summary>3. Which overlay would you use to change /etc/hosts on running nodes without rebooting?</summary>

The runtime overlay (`hosts`). Rebuild it with `wwctl overlay build`, then either
wait 60 s or `wwctl ssh <node> systemctl reload wwclient`.
</details>

## Going deeper

- Introduction: <https://warewulf.org/docs/v4.6.x/getting-started/introduction.html>
- Provisioning overview: <https://warewulf.org/docs/v4.6.x/getting-started/provisioning.html>
- Network planning: <https://warewulf.org/docs/v4.6.x/getting-started/network.html>
