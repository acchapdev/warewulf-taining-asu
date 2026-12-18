---
title: First boot
part: Core
minutes: 60
order: 8
---

# First boot

**Goal:** watch a machine you own PXE boot into an OS that does not exist on its
disk, and know what to check when it does not.

## Before you press the button

Run through this list. Each line is a real reason a first boot fails.

```bash
wwctl image list --long                 # image exists, has a kernel, is built
wwctl node list --all n1                # n1 resolves to that image
wwctl overlay build n1                  # overlays built for n1
wwctl node list --net n1                # n1 has the right MAC and IP
systemctl is-active warewulfd dhcpd tftp nfs-server
```

And on the node's firmware: network boot enabled, PXE first, Secure Boot off.

## Boot it

Power on PC 2 with a monitor and keyboard attached (or a serial console — see
lesson 10). What you should see, in order:

```
1. Firmware PXE: "Booting from network..."      <- DHCP + TFTP worked
2. iPXE banner, then a second DHCP exchange     <- iPXE got its config
3. A line like: .../kernel/52:54:00:00:00:01    <- warewulfd served the kernel
4. Linux boot messages, kernel version matches   <- kernel + initramfs loaded
5. systemd starts; login prompt "n1 login:"      <- overlays applied
```

The whole thing takes 20–60 seconds on a lab machine.

On the server, watch it happen:

```bash
sudo journalctl -u warewulfd -f
```

Every request the node makes is logged there with its MAC address. If the node
gets as far as DHCP, you will see it here.

## Check the node's progress

```bash
wwctl node status
```

```
NODENAME   STAGE              SENT                  LASTSEEN (s)
n1         RUNTIME_OVERLAY    __RUNTIME__.img.gz    16
```

The stages a node passes through are:

`EFI` → `IPXE` → `KERNEL` → `IMAGE` → `INITRAMFS` → `SYSTEM_OVERLAY` → `RUNTIME_OVERLAY`

A node that stops at `KERNEL` never got its kernel into memory; one that stops at
`SYSTEM_OVERLAY` booted the kernel but could not fetch the overlay. This is the
fastest way to localise a boot failure.

## Once it is up

Log in (root, via the keys you configured, or on the console). Then look at the
node from the inside:

```bash
hostname                                   # n1
cat /etc/os-release                        # the image's OS
ip -br addr                                # address from nodes.conf
cat /etc/hosts                             # generated from all nodes
cat /proc/cmdline                          # kernel args from the node config
mount | head                               # root is RAM, not a disk
df -h /                                    # ~50% of RAM
systemctl status wwclient                  # the agent is running
journalctl -b -u wwclient | tail           # it fetched the runtime overlay
```

The thing to internalise: **there is no OS on the disk.** `df -h /` shows a
tmpfs. Reboot the node and it comes back identical.

## When it does not boot

Work down the chain — each row assumes the ones above it worked.

| Where it stops | Likely cause | Check |
|---|---|---|
| Firmware: no PXE option / no DHCP | wrong NIC, no link, `dhcpd` not running, wrong range | `journalctl -u dhcpd`, `systemctl status dhcpd`, `tcpdump -i <nic> port 67 or 68` |
| DHCP works, TFTP times out | `tftp` not running, firewalld, SELinux labels | `systemctl status tftp`, `restorecon -Rv /var/lib/tftpboot/` |
| iPXE starts, then "Nothing to boot" | node's MAC not in `nodes.conf`, or no image assigned | `wwctl node list --net`, `journalctl -u warewulfd` |
| Kernel loads, then panic / dracut emergency | bad kernel args, missing driver, image problem | add `rd.shell rd.debug` to `--kernelargs` |
| Kernel boots, no network | wrong `--netdev` name, overlay missing | `wwctl overlay list --all`, render the network template |
| Boots, wrong hostname / missing files | overlay not built or not in the list | `wwctl overlay build n1` |

### Three debugging tools worth knowing

**1. The iPXE shell.** Press `Ctrl-B` when iPXE starts. You get a prompt where
you can run the same commands the boot script runs:

```
set base http://10.0.0.1:9873
set hwaddr 52:54:00:00:00:01
kernel --name kernel ${base}/kernel/${hwaddr}
imgextract --name image ${base}/image/${hwaddr}?compress=gz
imgextract --name system ${base}/system/${hwaddr}?compress=gz
imgextract --name runtime ${base}/runtime/${hwaddr}?compress=gz
boot kernel initrd=image initrd=system initrd=runtime
```

If those work by hand, the problem is the generated script, not the server.

**2. A pre-init shell.** Add to the node (or profile) and reboot:

```bash
wwctl node set n1 --kernelargs="rdinit=/bin/sh"
```

You land in the initramfs with the image mounted — you can inspect `/warewulf`,
`/etc`, and see exactly what the node received. Remove it when done.

**3. Verbose dracut.** For two-stage boots:

```bash
wwctl profile set -y default --kernelargs="rd.shell,rd.debug,log_buf_len=1M"
```

## Lab

1. Boot the node. Watch the console and `journalctl -u warewulfd -f` at the same
   time.
2. Run `wwctl node status` while it boots — try to catch it mid-sequence.
3. Log in and run the "once it is up" commands. Save `df -h /` and
   `cat /proc/cmdline` to your notes.
4. Break it on purpose: `wwctl node set n1 --hwaddr=00:00:00:00:00:00`, rebuild
   nothing, reboot the node. Watch it fail at iPXE. Fix it, reboot, confirm.
5. Break it differently: `wwctl node unset n1 --image` after removing the image
   from the profile. Watch the failure mode. Fix it.

## Check yourself

<details><summary>The node shows stage <code>KERNEL</code> and never advances. What has it done and what has it not?</summary>

It got an address, iPXE, and the kernel — so DHCP, TFTP and warewulfd's HTTP are
all working. It has not fetched the image, which points at the image (not built,
no kernel, too large for the firmware) or at the node's image assignment.
</details>

<details><summary>Why does <code>df -h /</code> show a tmpfs on a Warewulf node?</summary>

Because the root filesystem is the image loaded into RAM as an initramfs. There
is nothing on local disk. That is why logs vanish on reboot and why scratch
space needs a real disk or NFS.
</details>

## Going deeper

- Bootloaders (iPXE, GRUB, two-stage dracut): <https://warewulf.org/docs/v4.6.x/server/bootloaders.html>
- Troubleshooting: <https://warewulf.org/docs/v4.6.x/troubleshooting/troubleshooting.html>
