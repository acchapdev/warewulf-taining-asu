---
title: Glossary
part: Appendices
minutes: 5
order: 91
---

# Glossary

**Asset key** — A secret stored in a node's firmware asset tag and in
`nodes.conf`. The node sends it when provisioning; `warewulfd` only answers if
they match.

**BMC** — Baseboard Management Controller. The little computer in a server that
provides IPMI (power control, serial console, sensors).

**Distribution overlay** — An overlay shipped with Warewulf, in
`/usr/share/warewulf/overlays/`.

**Dracut** — The initramfs generator on EL/SUSE systems. Warewulf's
`warewulf-dracut` package adds a module that lets a small initramfs download the
real image: the *two-stage boot*.

**Ignition** — A provisioning tool (from Fedora CoreOS) that Warewulf uses to
partition and format local disks at boot.

**Image** — The OS the nodes run: a chroot at
`/var/lib/warewulf/chroots/<name>/rootfs`, built into a compressed archive.

**initramfs** — An archive loaded into RAM at boot. Warewulf's default
single-stage boot loads the whole OS image as the initramfs, so the node's root
filesystem lives in RAM.

**iPXE** — An open-source network boot firmware. Warewulf uses it (or GRUB) as
the bootloader that fetches the kernel and image over HTTP.

**IPMI** — Intelligent Platform Management Interface. The protocol used to talk
to a BMC (`wwctl power`, `wwctl node console`).

**Overlay** — A small tree of files and templates layered on top of the image,
rendered per node.

**Profile** — A named set of node settings inherited by nodes. Every node is in
`default` unless told otherwise.

**Provisioning network** — The isolated network between the Warewulf server and
the nodes. DHCP and TFTP run here and nowhere else.

**Runtime overlay** — Overlay applied at boot and re-applied every 60 seconds by
`wwclient`. For changes that should not need a reboot.

**Site overlay** — An overlay you created or modified, in
`/var/lib/warewulf/overlays/`. Shadows a distribution overlay of the same name.

**Stateless provisioning** — Booting nodes into an OS image held in RAM, with no
OS installed on local disk. Reboot = reset to the declared state.

**System overlay** — Overlay applied once at boot, together with the image.

**syncuser** — The feature that aligns UIDs/GIDs between the server and the
image (and merges users at boot). Needed for Munge and Slurm.

**TFTP** — Trivial File Transfer Protocol. Used only to hand the bootloader
binary to the node's firmware.

**warewulfd** — The Warewulf server daemon. HTTP on port 9873, plus boot status
tracking.

**wwclient** — The agent on each node that re-fetches the runtime overlay every
`update interval` seconds.

**wwctl** — The command-line interface.

**wwinit** — The overlay whose script runs before `init`, setting up loopback,
the BMC and SELinux labels.
