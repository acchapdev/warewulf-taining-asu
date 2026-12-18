---
title: Appendix — the Vagrant lab
part: Appendices
minutes: 20
order: 92
---

# Appendix: the Vagrant lab (Path B)

The Warewulf project maintains a Vagrant environment that builds a complete
three-VM cluster on a Linux host:

- `wwctl` — the Warewulf server (Rocky Linux 9), fully configured
- `n1`, `n2` — compute nodes, PXE booting from `wwctl` over a private libvirt
  network (`netboot`, 10.100.100.0/24)
- **virtual BMC** — so `wwctl power on n1` really turns a VM on

A copy of the upstream `vagrant/` directory is in this project at
[`labs/vagrant/`](labs/vagrant/README.md). The full upstream README is in
`labs/vagrant/README.md`; this page is the short version.

## Requirements

- Linux host with hardware virtualization (VT-x/AMD-V)
- 8 GB RAM (the server VM gets 2 GB, each node 768 MB by default)
- ~40 GB free disk
- Vagrant 2.4.x and the `vagrant-libvirt` plugin

## 1. Host prerequisites (EL 9)

```bash
sudo dnf groupinstall -y "Virtualization Host"
sudo systemctl enable --now libvirtd
sudo usermod -aG libvirt "$USER"        # log out and back in

sudo virsh net-list --all
sudo virsh net-start default 2>/dev/null || true
sudo virsh net-autostart default
```

## 2. Vagrant and the libvirt plugin

```bash
sudo dnf install -y dnf-plugins-core
sudo dnf config-manager --add-repo https://rpm.releases.hashicorp.com/RHEL/hashicorp.repo
sudo dnf install -y vagrant

sudo dnf config-manager --set-enabled crb
sudo dnf groupinstall -y "Development Tools"
sudo dnf install -y libvirt-devel libxml2-devel libxslt-devel ruby-devel \
  gcc gcc-c++ make cmake zlib-devel pkgconf-pkg-config byacc wget rpm-build

export CONFIGURE_ARGS="--with-libvirt-include=/usr/include/libvirt --with-libvirt-lib=/usr/lib64"
vagrant plugin install vagrant-libvirt
vagrant plugin list
```

## 3. Bring it up

```bash
cd labs/vagrant
export WW_VERSION=4.7.2        # default in the Vagrantfile may be older
vagrant init-warewulf          # 5-10 min: creates wwctl, n1, n2 + virtual BMC
```

Then deploy an OS to the two nodes (the script builds an Alpine image, imports
it, creates an `alpine` profile and power-cycles both nodes):

```bash
vagrant ssh wwctl -c "sudo ./alpine-boot.sh"
vagrant ssh wwctl -c "sudo wwctl node list"
vagrant ssh wwctl -c "sudo wwctl node status"
```

## 4. Use it

```bash
vagrant ssh wwctl
sudo wwctl power off n1
sudo wwctl power on n1
sudo wwctl node console n1
sudo wwctl ssh n1 hostname
```

## 5. Tear it down

```bash
vagrant cleanup-warewulf
```

## Notes

- The nodes boot **Alpine** by default. For the Rocky Linux 9 lessons, import
  `docker://ghcr.io/warewulf/warewulf-rockylinux:9` inside the `wwctl` VM and
  assign it — and raise `domain.memory` for the node VMs in the `Vagrantfile`
  (768 MB is only enough for Alpine; EL needs ~2 GB).
- `WW_VERSION` selects the Warewulf version installed in the `wwctl` VM.
- The Vagrantfile boots the node VMs from the network only
  (`domain.boot boot_network`), which is exactly what you want.
