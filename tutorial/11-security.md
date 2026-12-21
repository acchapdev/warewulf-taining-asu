---
title: Security
part: Operating
minutes: 45
order: 11
---

# Security

**Goal:** understand what is exposed by a default Warewulf install, and the
handful of controls that actually change it.

## The default posture

Provisioning is **not secure by default**, and the docs say so plainly. Anyone
who can reach `warewulfd` on the cluster network can ask for a node's kernel,
image and overlays by claiming that node's MAC address. If an overlay contains a
secret — a Munge key, an SSH host key, a database password — they can download
it.

The default `warewulf: secure: true` is a partial mitigation: it only serves the
**runtime overlay** and `/files/` to clients connecting from a **privileged TCP
port (< 1024)**. Ordinary users on a node cannot fetch them; root can. The
system overlay and the image are always served.

So the real question is: *who can reach the cluster network?*

## The controls, in order of value

### 1. A dedicated provisioning VLAN (the real answer)

Put the provisioning network on its own VLAN, and do **not** make that VLAN
available to the booted OS. Nodes boot on the provisioning VLAN; once up, they
live on the production VLAN.

This is the recommendation in the docs, and it is what a well-run site does. It
is a switch configuration, not a Warewulf setting — and it is one of the first
things to check when you take over: *is the provisioning network isolated?*

### 2. Asset keys

Most server firmware has a chassis asset tag readable only by root or by someone
at the console. Set it on the node and in `nodes.conf`:

```bash
sudo wwctl node set n1 --assetkey "ASSET-12345"
```

The node sends its asset tag with every provisioning request; `warewulfd` only
answers if it matches. Someone spoofing the MAC still fails.

### 3. Secure Boot + GRUB

With GRUB as the bootloader and Secure Boot enabled, nodes only boot
distributor-signed kernels, and unsigned kernel modules cannot be loaded. This
is a *tech preview* in 4.6/4.7 (`grubboot: true`, signed shim/GRUB in TFTP).
Plan it as a project, not a checkbox.

### 4. TLS

```yaml
warewulf:
  tls: true
  tls port: 9874
```

```bash
sudo wwctl configure tls                 # self-signed cert in /etc/warewulf/tls/
sudo wwctl configure tls --import        # or bring your own
sudo systemctl restart warewulfd
```

With TLS on, the runtime overlay is delivered over HTTPS only, and `wwclient`
verifies the server. The kernel and system image are still fetched over plain
HTTP — that is a documented limitation, and another reason the VLAN matters.
The `warewulf` firewalld service already opens 9874.

### 5. Tighten the routes

`warewulf: secure` can be `true` (default), `false`, `all`, or a list:

```yaml
warewulf:
  secure:
    - runtime
    - system
```

`all` requires every route (runtime, system, `/files/`) to come from a privileged
port. Securing `system` **requires the two-stage dracut boot** — iPXE and GRUB
cannot fetch the system overlay from a privileged port, so single-stage boots
fail. `wwclient` uses TCP port 987 by default when `runtime` is secured.

### 6. TPM

With TLS and GRUB boot, a node's TPM can be used to release the runtime overlay
only to the machine that booted the kernel and images the server sent. This is
the strongest per-node control and the most involved to set up.

## On the server itself

- **firewalld**: only `warewulf`, `dhcp`, `nfs`, `tftp` need to be open. If you
  use nftables directly, permit TCP 9873 (and 9874 if TLS) from the cluster
  network only.
- **SELinux**: Warewulf runs in enforcing mode. If TFTP or the built overlays
  misbehave after an install or upgrade, `restorecon -Rv /var/lib/tftpboot/` and
  `restorecon -Rv /var/lib/warewulf/` fix the labels.
- **`nodes.conf`** contains BMC passwords in plaintext: `chmod 600`.
- **`/etc/warewulf/keys/`** holds the cluster SSH host keys. Anyone who can read
  them can impersonate any node.

## What to check when you take over

1. Is the provisioning network isolated (VLAN or physically separate)? If not,
   is `dhcp: template` set to `static`?
2. Are overlay files that contain secrets served over HTTP to anyone?
3. Is TLS on? Is `warewulf: secure` still `true`?
4. Who can reach DHCP/TFTP/9873 from outside the cluster network?
5. Are BMCs on a management VLAN with non-default credentials?
6. Is `nodes.conf` world-readable?

## Lab

1. On your lab server, look at what a stranger can fetch (from the head node,
   pretending to be the node):

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://10.0.0.1:9873/kernel/<node-mac>
curl -sS -o /dev/null -w '%{http_code}\n' http://10.0.0.1:9873/system/<node-mac>
```

   Both return content. That is the exposure.

2. Enable TLS and restart, then confirm the runtime overlay now requires HTTPS.
3. Add an asset key to n1 and reboot it — it should still boot (the tag on the
   machine must match; read it on the node with `sudo dmidecode -s chassis-asset-tag`).
   If you cannot set the tag on your hardware, note that the node will now fail
   to provision — which is the point of the control.

## Check yourself

<details><summary>Why is a provisioning VLAN stronger than TLS here?</summary>

Because TLS only protects the runtime overlay: the kernel and the whole OS image
are still fetched over plain HTTP, and the image can contain secrets too. A VLAN
removes the attacker's ability to reach the server at all.
</details>

<details><summary>You set <code>warewulf: secure: all</code>. Nodes stop booting. Why?</summary>

Securing the `system` route means iPXE/GRUB can no longer fetch the system
overlay from a privileged port. You need the two-stage dracut boot (and a
rebuilt initramfs) for that to work.
</details>

## Going deeper

- Security: <https://warewulf.org/docs/v4.6.x/server/security.html>
- Bootloaders (Secure Boot, GRUB): <https://warewulf.org/docs/v4.6.x/server/bootloaders.html>
