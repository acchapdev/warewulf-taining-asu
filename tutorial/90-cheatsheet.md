---
title: Command cheat sheet
part: Appendices
minutes: 5
order: 90
---

# Command cheat sheet

## Paths

```
/etc/warewulf/warewulf.conf      server configuration
/etc/warewulf/nodes.conf         node registry (the file to back up)
/etc/warewulf/ipxe/              iPXE script templates
/etc/warewulf/keys/              cluster SSH host keys
/etc/warewulf/tls/               TLS cert and key

/var/lib/warewulf/chroots/       images (<name>/rootfs/)
/var/lib/warewulf/overlays/      site overlays
/usr/share/warewulf/overlays/    distribution overlays
/var/lib/warewulf/provision/     built images and per-node overlay archives
/var/lib/tftpboot/warewulf/      bootloader binaries
```

## Server

```bash
wwctl configure --all            # dhcp, tftp, nfs, ssh, hostfile, tls, warewulfd
wwctl configure dhcp|tftp|nfs|ssh|hostfile|tls|warewulfd
systemctl restart warewulfd
journalctl -u warewulfd -f
wwctl version
```

## Nodes

```bash
wwctl node list                  # summary
wwctl node list --net            # interfaces
wwctl node list --ipmi           # BMC
wwctl node list --all n1         # every field + its source
wwctl node list --yaml | --json
wwctl node status                # boot progress per node

wwctl node add n1 --ipaddr=10.0.2.1
wwctl node add n[2-4] --ipaddr=10.0.2.2
wwctl node set n1 --image=rockylinux-9 --netdev=eth0 --hwaddr=52:54:00:00:00:01
wwctl node set n1 --tagadd role=gpu --nettagadd DNS1=1.1.1.1
wwctl node unset n1 --image
wwctl node edit n1               # YAML editor (resources, disks)
wwctl node delete n5
wwctl node export n1 > n1.yaml
wwctl node import nodes.yaml     # overwrites existing nodes
```

## Profiles

```bash
wwctl profile list
wwctl profile list --all default
wwctl profile set -y default --image=rockylinux-9
wwctl profile set -y default --system-overlays=... --runtime-overlays=...
wwctl profile edit default
```

## Images

```bash
wwctl image import --build docker://ghcr.io/warewulf/warewulf-rockylinux:9 rockylinux-9
wwctl image import --build --platform amd64 docker://... rockylinux-9   # other arch than the server
wwctl image import --build "$(podman image mount localhost/myimg:latest)" myimg  # from a Containerfile build
wwctl image list --long
wwctl image kernels
wwctl image shell rockylinux-9
wwctl image exec rockylinux-9 -- /usr/bin/dnf -y install vim
wwctl image build rockylinux-9
wwctl image syncuser rockylinux-9
wwctl image copy rockylinux-9 rockylinux-9-test
wwctl image delete rockylinux-9-test
```

## Overlays

```bash
wwctl overlay list               # SITE column
wwctl overlay list --all
wwctl overlay list --path
wwctl overlay create motd
wwctl overlay import --parents motd /etc/motd
wwctl overlay edit motd /etc/motd.ww
wwctl overlay show motd /etc/motd.ww --render=n1
wwctl overlay show dhcpd etc/dhcp/dhcpd.conf.ww --render-host   # server-side (host) templates
wwctl overlay info motd etc/motd.ww          # 4.6.5+
wwctl overlay chown motd /etc/motd root root
wwctl overlay chmod motd /etc/motd 0644
wwctl overlay delete motd /etc/motd
wwctl overlay delete motd
wwctl overlay build              # all nodes
wwctl overlay build n1
```

## Power and console

```bash
wwctl power status n[1-4]
wwctl power on|off|cycle|reset|soft n1
wwctl node console n1
wwctl node sensors n1
```

## Remote commands

```bash
wwctl ssh n1 systemctl status slurmd
wwctl ssh n[1-4] uptime
```

## Housekeeping

```bash
wwctl clean                      # OCI cache + overlays of deleted nodes
wwctl upgrade config
wwctl upgrade nodes --add-defaults --replace-overlays
wwctl upgrade config --output-path=-
```

## On a node

```bash
cat /proc/cmdline
df -h /
mount | head
systemctl status wwclient
journalctl -b -u wwclient
```

## iPXE shell (Ctrl-B)

```
set base http://10.0.0.1:9873
set hwaddr 52:54:00:00:00:01
kernel --name kernel ${base}/kernel/${hwaddr}
imgextract --name image ${base}/image/${hwaddr}?compress=gz
imgextract --name system ${base}/system/${hwaddr}?compress=gz
imgextract --name runtime ${base}/runtime/${hwaddr}?compress=gz
boot kernel initrd=image initrd=system initrd=runtime
```
