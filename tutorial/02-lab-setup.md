---
title: Build your lab
part: Orientation
minutes: 60
order: 2
---

# Build your lab

**Goal:** a machine you can break. Do not do any of this on the work cluster.

You have three options. Pick one, get it working, and do not spend more than one
session on it — the lab is a means, not the point.

| Path | What you need | Fidelity | Use it for |
|------|---------------|----------|------------|
| **A. Two spare PCs** | 2 wired x86_64 machines, a cable | Real PXE, real firmware, real NICs | Everything, including lesson 8 |
| **B. One spare PC** | 1 machine with VT-x/AMD-V, 8 GB RAM | 3 VMs + virtual IPMI | Everything, including IPMI (lesson 10) |
| **C. MacBook only** | UTM (free) | 1 VM, no PXE | Lessons 3–7 and 11–15 |

**Recommendation:** Path A if both spare machines have a wired NIC. Path B if you
only have one good machine. Use Path C for evening reading and CLI practice, and
Path A or B for the boot lessons.

> **Laptops with only Wi-Fi cannot be compute nodes.** PXE needs a wired NIC.
> A USB Ethernet adapter is fine for the head node, but the *node* must PXE boot
> from a real wired interface.

---

## Path A — two spare PCs (recommended)

### What you need

- **PC 1 (head node, hostname `wwctl`)**: x86_64, 4 GB RAM minimum (8 GB is
  comfortable), 40 GB disk, one wired NIC, and some way to reach the internet
  during setup.
- **PC 2 (compute node, `n1`)**: x86_64, 4 GB RAM, any disk (it will not be
  used), one wired NIC.
- **A network link between them**: a single Ethernet cable is enough on modern
  NICs (auto-MDIX). A small 5-port switch is nicer if you add a second node
  later.

### The one rule

> **Warewulf's DHCP server must only ever run on the isolated link between the
> two machines.** If you enable it while the head node is plugged into your home
> or office network, it will hand out addresses and PXE pointers to real
> machines.

### Step 1 — Internet for the head node

You need internet on PC 1 to install packages and pull the OS image. Pick
whichever fits your hardware:

- **Two NICs (best):** NIC 1 → your normal network (internet). NIC 2 → the node.
- **One NIC + Wi-Fi:** Wi-Fi → internet. NIC → the node. (Most laptops.)
- **One NIC, nothing else:** install and pull the image first while plugged into
  your normal network *with Warewulf's DHCP disabled* (it is disabled by default
  until you run `wwctl configure dhcp`), then move the cable to the node. If you
  need to pull another image later, put the cable back and stop `dhcpd` first.

### Step 2 — Install Rocky Linux 9 on PC 1

Any supported distro works (EL 9, Debian 12, openSUSE Leap), but EL 9 is what
most Warewulf clusters run, and the docs assume it. Do a minimal install.

Give the *internet* interface a normal DHCP address. Leave the provisioning
interface alone for now — you will give it a static address in lesson 3.

```bash
# after install, confirm you have internet
sudo dnf -y install epel-release
```

### Step 3 — Prepare PC 2 (the node)

In its firmware setup (F2/Del at power-on):

- Enable **network boot / PXE** and put it first in the boot order.
- **Disable Secure Boot** (the default iPXE path is not signed; signed GRUB boot
  is a topic for lesson 11).
- Note the **MAC address** of the wired NIC. You will need it in lesson 5.
- Leave the disk as it is. Warewulf will not touch it.

### Step 4 — Wire them together

```
   internet ---- [ NIC1 | PC 1 (wwctl) | NIC2 ] ---- cable ---- [ NIC | PC 2 (n1) ]
```

Unplug PC 2 from everything else. It should be connected to nothing except PC 1.

### Done looks like

- PC 1 boots, has internet, and `ip -br link` shows a second interface with no
  address.
- PC 2 is set to network boot and you know its MAC address.

---

## Path B — one spare PC, three VMs (official Vagrant lab)

This is the Warewulf project's own development environment: one server VM and
two node VMs, with **virtual BMC** so `wwctl power on n1` really powers a VM on.
It is the only path where you can practise IPMI (lesson 10) without hardware.

Requirements: a Linux host with hardware virtualization (VT-x/AMD-V), 8 GB RAM,
and ~40 GB free disk.

```bash
# on the spare Linux machine
sudo dnf groupinstall -y "Virtualization Host"      # or zypper -t pattern kvm_server kvm_tools
sudo systemctl enable --now libvirtd
sudo usermod -aG libvirt "$USER"                    # log out and back in afterwards
```

Install Vagrant and the `vagrant-libvirt` plugin, then use the copy of the
upstream `vagrant/` directory that ships with this course:

```bash
cd labs/vagrant
vagrant init-warewulf          # 5-10 min: creates wwctl, n1, n2 and virtual BMC
vagrant ssh wwctl -c "sudo ./alpine-boot.sh"   # 2-3 min: builds an image, boots n1 and n2
vagrant ssh wwctl -c "sudo wwctl node status"
```

Full instructions, including the plugin install and troubleshooting, are in
[Appendix: the Vagrant lab](92-lab-vagrant.html).

> The Vagrant lab boots **Alpine** by default. That is fine for learning the
> mechanics, but for lessons 4–7 and 12 switch the nodes to the Rocky Linux 9
> image as shown in the lessons — the commands are the same.

---

## Path C — MacBook only (UTM)

You can do most of this course on a Mac with one Linux VM. What you cannot do
easily is PXE boot a second VM, because UTM's shared and host-only networks run
macOS's own DHCP server, which collides with Warewulf's. (There is an
experimental workaround in [Appendix: MacBook notes](93-lab-macbook.html).)

What works well: everything that is *configuration* — images, overlays,
templates, node definitions, rendering, Slurm config generation. That is most of
the daily work.

1. Install [UTM](https://mac.getutm.app/).
2. Create a VM: **Virtualize** (Apple Silicon) or **Emulate** (Intel), Linux,
   Rocky Linux 9 aarch64/x86_64 ISO, 4 GB RAM, 30 GB disk.
3. Install Rocky Linux 9, then install Warewulf from the matching RPM
   (`aarch64` on Apple Silicon, `x86_64` on Intel). Everything in lesson 3
   applies, except the PXE boot at the end of lesson 8.
4. When the lessons say "boot the node", instead inspect what the node *would*
   receive:

```bash
wwctl overlay show hosts etc/hosts.ww --render=n1     # render a template for n1
wwctl node list --all n1                              # what n1's config resolves to
wwctl node status                                     # nothing, until a node boots
```

> **Tip:** on Apple Silicon, `wwctl image import` pulls the arm64 variant of the
> image automatically. Overlays and templates are architecture-independent, so
> the skills transfer 1:1 to your x86_64 work cluster.

---

## Check yourself

<details><summary>Why is a Wi-Fi-only laptop useless as a Warewulf compute node?</summary>

Because the node has to PXE boot, and PXE is a firmware-level network boot that
only works over a wired Ethernet NIC. Wi-Fi requires an OS and a supplicant.
</details>

<details><summary>You plugged the head node into the office network and ran <code>wwctl configure dhcp</code>. What did you just do?</summary>

You started a DHCP server on the office LAN that hands out cluster addresses
(10.0.1.x) and a `next-server` pointing at your head node. Any machine that
broadcasts a DHCP request may get an unusable lease. Stop `dhcpd` immediately,
move the interface to the isolated link, and only then re-enable it.
</details>

## Going deeper

- Network planning: <https://warewulf.org/docs/v4.6.x/getting-started/network.html>
- Development environment (upstream notes): <https://warewulf.org/docs/v4.6.x/contributing/development-environment.html>
