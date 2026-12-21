---
title: Install the server
part: Core
minutes: 45
order: 3
---

# Install the server

**Goal:** a running Warewulf server with `warewulfd`, DHCP, TFTP, NFS and SSH
configured, listening on the cluster network.

## 1. Give the provisioning NIC a static address

The cluster network in this course is `10.0.0.0/22` with the server at
`10.0.0.1` — the same scheme the official docs use, so you can cross-reference.

```bash
# find the interface that is cabled to your node
ip -br link
# e.g. enp3s0  UP  00:11:22:33:44:55

# give it a static address, no gateway, never a default route
sudo nmcli con mod "Wired connection 2" \
  ipv4.method manual ipv4.addresses 10.0.0.1/22 ipv4.never-default yes
sudo nmcli con up "Wired connection 2"
ip -br addr show enp3s0        # should show 10.0.0.1/22
```

> If the head node has only one NIC and no Wi-Fi, you are now offline. That is
> expected; do step 2 before moving the cable.

## 2. Install Warewulf

The preferred method is the RPM from GitHub releases. Match your distro and
architecture:

```bash
# Enterprise Linux 9, x86_64 — check the releases page for the current version
sudo dnf install -y https://github.com/warewulf/warewulf/releases/download/v4.7.2/warewulf-4.7.2-1.el9.x86_64.rpm

# on Debian/Ubuntu, use the .deb from the same releases page
# on openSUSE Leap, use the .rpm for suse.lp156
```

Packages exist for el8 and el9. On aarch64 (Apple Silicon VM, ARM server) use
the `aarch64` RPM.

Building from source is only needed if you are patching Warewulf itself:

```bash
sudo dnf install -y git epel-release
sudo dnf install -y golang {libassuan,gpgme}-devel unzip tftp-server dhcp-server \
  nfs-utils squashfs-tools ipxe-bootimgs-{x86,aarch64}
git clone https://github.com/warewulf/warewulf.git
cd warewulf && PREFIX=/usr/local make defaults && sudo make install
```

## 3. Open the firewall (or turn it off in the lab)

```bash
sudo systemctl restart firewalld
sudo firewall-cmd --permanent --add-service=warewulf
sudo firewall-cmd --permanent --add-service=dhcp
sudo firewall-cmd --permanent --add-service=nfs
sudo firewall-cmd --permanent --add-service=tftp
sudo firewall-cmd --reload
```

In a lab you may simply `sudo systemctl disable --now firewalld`. Do not do that
on the real cluster — the four services above are the whole list you need.

## 4. Read `warewulf.conf`

Everything the server does is driven by `/etc/warewulf/warewulf.conf`. Open it
and change at least `ipaddr`, `netmask` and `network`:

```yaml
ipaddr: 10.0.0.1              # the server's address on the cluster network
netmask: 255.255.252.0
network: 10.0.0.0

warewulf:
  port: 9873                  # HTTP port for kernels, images, overlays
  secure: true                # runtime overlay + /files/ only from privileged ports
  update interval: 60         # seconds between wwclient runtime overlay fetches
  autobuild overlays: true    # rebuild node overlays when config changes
  host overlay: true
  grubboot: false             # false = iPXE (default), true = GRUB

dhcp:
  enabled: true
  template: default
  systemd name: dhcpd
  overlays: dhcpd
  range start: 10.0.1.1       # dynamic range for booting nodes
  range end: 10.0.1.255

tftp:
  enabled: true
  tftproot: /var/lib/tftpboot
  systemd name: tftp
  overlays: tftproot
  ipxe:
    "00:00": undionly.kpxe                 # BIOS
    "00:07": ipxe-snponly-x86_64.efi       # x86_64 UEFI
    "00:09": ipxe-snponly-x86_64.efi       # x86_64 UEFI (alternate)
    00:0B: arm64-efi/snponly.efi           # arm64 UEFI

nfs:
  enabled: true
  systemd name: nfs-server
  overlays: nfsd

ssh:
  overlays: ssh.wwctl
hostfile:
  overlays: hosts
```

The keys worth understanding now:

- **`ipaddr`** must match the address you gave the NIC. Warewulf puts it in DHCP
  responses, iPXE scripts and the nodes' `wwclient` config. If it is wrong,
  nothing boots.
- **`dhcp:range start/end`** must be inside `network` and must not overlap the
  static addresses you give nodes (this course uses `10.0.2.x` for nodes).
- **`dhcp:template`** is `default` (dynamic range) or `static` (one `host`
  stanza per node, no range — see lesson 2 for when that is safe).
- **`secure: true`** is what you want (the packaged file ships with `false`; the
  docs treat `true` as the default when the key is unset). It means the runtime
  overlay and `/files/` are only served to clients connecting from a privileged
  port (< 1024), so ordinary users on a node cannot download them.
- **`overlays:`** under each service is the *host overlay* applied to the server
  itself when that service is configured. This is how `dhcpd.conf`, `/etc/exports`
  and `/etc/hosts` get generated.

## 5. Start the daemon and configure the services

```bash
sudo systemctl enable --now warewulfd
sudo wwctl configure --all
```

`wwctl configure --all` runs every service step:

| Command | What it does |
|---------|--------------|
| `wwctl configure dhcp` | writes `/etc/dhcp/dhcpd.conf` from the `dhcpd` overlay and restarts `dhcpd` |
| `wwctl configure tftp` | copies iPXE binaries into `/var/lib/tftpboot/warewulf/` and starts `tftp` |
| `wwctl configure nfs` | writes `/etc/exports` and restarts the NFS server |
| `wwctl configure ssh` | generates host keys in `/etc/warewulf/keys/` and sets up passwordless SSH |
| `wwctl configure hostfile` | writes `/etc/hosts` on the server |
| `wwctl configure tls` | creates a self-signed certificate (lesson 11) |
| `wwctl configure warewulfd` | writes the systemd unit's environment |

Re-run `wwctl configure --all` **and** `systemctl restart warewulfd` every time
you change `warewulf.conf`.

## 6. Verify

```bash
wwctl version
systemctl status warewulfd --no-pager
ss -lntp | grep 9873                       # warewulfd listening on 10.0.0.1:9873
curl -sS -o /dev/null -w '%{http_code}\n' http://10.0.0.1:9873/   # some HTTP code, not a refusal
ls /var/lib/tftpboot/warewulf/             # ipxe binaries
systemctl status dhcpd tftp nfs-server --no-pager
cat /etc/dhcp/dhcpd.conf                   # generated; do not hand-edit
```

On SELinux systems, if TFTP cannot serve files:

```bash
sudo restorecon -Rv /var/lib/tftpboot/
```

### When it goes wrong

| Symptom | Cause |
|---------|-------|
| `dhcpd` will not start | `range start/end` is outside `network`/`netmask`, or the interface has no address |
| `warewulfd` starts then dies | `ipaddr` does not match any local address |
| `curl` to 9873 is refused | firewalld, or `warewulfd` not running |
| TFTP times out | firewalld, SELinux labels on `/var/lib/tftpboot`, or `tftp` not enabled |
| `wwctl configure dhcp` complains | another DHCP server is running on the machine |

## Lab

1. Do steps 1–6 on your head node.
2. Save the output of `wwctl version`, `ip -br addr`, and `cat /etc/dhcp/dhcpd.conf`
   into a file in your lab notes. You will compare against it in lesson 8.
3. Change `ipaddr` to a wrong value, restart `warewulfd`, and watch what breaks.
   Change it back. This is the single most common misconfiguration.

## Check yourself

<details><summary>Why does <code>wwctl configure --all</code> have to be re-run after editing <code>warewulf.conf</code>?</summary>

Because `warewulf.conf` is not read by `dhcpd`, `tftp` or NFS. Warewulf renders
those services' configuration files from host overlays and restarts them. Until
you re-run `wwctl configure`, the services still have the old files.
</details>

<details><summary>What is the difference between the DHCP range and the node addresses?</summary>

The DHCP range (`10.0.1.1–10.0.1.255`) is only used during the brief PXE/DHCP
exchange at boot. Each node also has a static address in `nodes.conf`
(`10.0.2.x`) that Warewulf writes into the node's network configuration. They
must not overlap, or a node can end up with an address someone else leased.
</details>

## Going deeper

- Enterprise Linux quickstart: <https://warewulf.org/docs/v4.6.x/getting-started/el-quickstart.html>
- Debian quickstart: <https://warewulf.org/docs/v4.6.x/getting-started/debian-quickstart.html>
- Server configuration reference: <https://warewulf.org/docs/v4.6.x/server/configuration.html>
