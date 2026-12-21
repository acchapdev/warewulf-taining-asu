---
title: Appendix — MacBook notes
part: Appendices
minutes: 15
order: 93
---

# Appendix: MacBook notes

## What works well

One Linux VM under [UTM](https://mac.getutm.app/) is a perfectly good Warewulf
**server** for learning everything except the PXE boot:

- installing and configuring `warewulfd`, `wwctl configure --all`
- importing and modifying images
- adding nodes and profiles, tags, networks
- writing overlays and templates, rendering them with `--render=<node>`
- generating a `slurm.conf` from the node registry
- running `wwctl image shell/exec`, `wwctl node list --all`, `wwctl overlay info`

That is most of the day-to-day work, and it is all architecture-independent.

## Why PXE between two macOS VMs is awkward

UTM's **Shared Network** and **Host Only** modes both run macOS's own DHCP
server (vmnet). Warewulf needs to be the only DHCP server on the provisioning
segment, because it hands out `next-server` and a boot filename. Two DHCP
servers on one L2 segment is a race, and the wrong winner leaves the node
unbootable.

Bridging to your real LAN is worse: Warewulf's DHCP would then serve your whole
office.

So on macOS you need an **isolated L2 segment with no DHCP server except
Warewulf's**. UTM does not offer that directly.

## The experimental route: QEMU socket networking

QEMU can connect VMs with a plain layer-2 link that has no DHCP server of its
own — exactly what you need. If you install QEMU (`brew install qemu`) you can
run the head node and one node VM on a shared `-netdev socket` or multicast
segment, and Warewulf's DHCP will be the only one there.

Sketch (Apple Silicon, arm64 guests):

```bash
# head node: listens on a local TCP port that acts as the virtual hub
qemu-system-aarch64 -M virt -cpu host -accel hvf -m 4096 -smp 2 \
  -drive file=wwctl.qcow2,if=virtio \
  -netdev user,id=uplink -device virtio-net-pci,netdev=uplink \
  -netdev socket,id=cluster,listen=127.0.0.1:12345 \
  -device virtio-net-pci,netdev=cluster,mac=52:54:00:00:00:fe

# node: connects to the hub, PXE boots over it
qemu-system-aarch64 -M virt -cpu host -accel hvf -m 2048 -smp 1 \
  -drive file=n1.qcow2,if=virtio \
  -netdev socket,id=cluster,connect=127.0.0.1:12345 \
  -device virtio-net-pci,netdev=cluster,mac=52:54:00:00:00:01 \
  -boot n
```

This is untested here and QEMU's socket netdev is fussy about multiple clients.
Treat it as a weekend experiment, not a requirement: **the boot lessons are much
easier on the two spare PCs**, where the firmware does the PXE work for you.

## Architecture: arm64 server, x86_64 nodes

The Warewulf server on an Apple Silicon Mac runs the `aarch64` RPM, but the
images it serves do not have to match it. `wwctl image import` takes the
platform of the server unless you pass `--platform` (alias `--arch`) or set
`WAREWULF_OCI_PLATFORM`:

```bash
sudo wwctl image import --build --platform amd64 \
  docker://ghcr.io/warewulf/warewulf-rockylinux:9 rockylinux-9
```

To *run* commands in a foreign-architecture image (`wwctl image shell`,
`wwctl image exec`), register QEMU's binfmt handlers once on the server:

```bash
sudo podman run --rm --privileged multiarch/qemu-user-static --reset -p yes
```

When the server and the nodes differ in architecture, also add the matching
`wwclient` overlay to the node's system overlays (`wwclient.x86_64` for x86_64
nodes). Overlays and templates are architecture-independent, so everything you
learn on the Mac transfers to the x86_64 work cluster.

## Practical advice

- Do lessons 3–7 and 11–15 on the MacBook VM; do lesson 8 (first boot) and
  lesson 10 (IPMI) on the spare hardware.
- On Apple Silicon use the `aarch64` Warewulf RPM; build x86_64 images with
  `--platform amd64` when you want them to match production.
- Keep the VM's disk at 30 GB or more — images are 1–2 GB each and the OCI cache
  adds more.
- `wwctl image import` needs internet from inside the VM; UTM's shared network
  gives you that.
