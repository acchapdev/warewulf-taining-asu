---
title: Nodes, profiles and networks
part: Core
minutes: 45
order: 5
---

# Nodes, profiles and networks

**Goal:** describe a node — its address, its MAC, its image, its overlays — and
understand where each value comes from.

## The node database

`/etc/warewulf/nodes.conf` is a YAML file holding every node and profile. You
can edit it by hand (it is supported), but:

- `wwctl` is safer and validates values;
- **after editing the file directly you must `systemctl restart warewulfd`**,
  or the daemon keeps serving the old data.

Everything else in this lesson is a wrapper around that file.

## Adding nodes

```bash
# one node, with its address
sudo wwctl node add n1 --ipaddr=10.0.2.1

# a range: the IP is incremented for you
sudo wwctl node add n[2-4] --ipaddr=10.0.2.2

# everything at once
sudo wwctl node add n1 \
  --netdev=eth0 --hwaddr=52:54:00:00:00:01 \
  --ipaddr=10.0.2.1 --netmask=255.255.252.0 --gateway=10.0.0.1 \
  --image=rockylinux-9 --profile=default \
  --kernelargs="quiet crashkernel=no"
```

Node names must be unique. Dots are allowed and used for grouping
(`n1.cluster`), and hostlist syntax works anywhere a node list is accepted:
`n[1-4]`, `n[1,3]`, `n[1,5-6]`.

> **If you use `dhcp: template: static`** (lesson 2), `dhcpd.conf` is generated
> at configure time: run `sudo wwctl configure dhcp` after adding or changing
> nodes, or the new MAC has no host stanza and the node gets no address.

## Looking at nodes

```bash
wwctl node list                    # name, profiles, network
wwctl node list --net n[1-4]       # per-interface detail
wwctl node list --ipmi             # BMC settings
wwctl node list --all n1           # every effective field + where it came from
```

`--all` is the command you will use most. The **SOURCE** column tells you
whether a value came from the node itself, from a profile, or from a built-in
default:

```
NODE  FIELD             SOURCE   VALUE
n1    Profiles          --       default
n1    ImageName         default  rockylinux-9
n1    Kernel.Args       default  quiet,crashkernel=no
n1    SystemOverlay     default  wwinit,wwclient,fstab,hostname,ssh.host_keys,...
```

When a node behaves differently from its neighbour, this is how you find out why.

## Profiles: set it once for many nodes

Every node is in the `default` profile unless told otherwise. Profiles are
cascaded — a node's own values always win over any profile.

```bash
wwctl profile list
wwctl profile list --all default

# cluster-wide defaults
sudo wwctl profile set -y default --image=rockylinux-9
sudo wwctl profile set -y default --netmask=255.255.252.0 --gateway=10.0.0.1
sudo wwctl profile set -y default \
  --system-overlays="wwinit,wwclient,fstab,hostname,ssh.host_keys,systemd.netname,NetworkManager" \
  --runtime-overlays="hosts,ssh.authorized_keys"
```

Use profiles for anything that is true of most nodes; use `wwctl node set` for
the exceptions. A common layout is one profile per hardware class or role
(`default`, `gpu`, `login`, `storage`).

## Setting and unsetting fields

```bash
sudo wwctl node set n1 --image=rockylinux-9
sudo wwctl node set n1 --kernelargs 'quiet,crashkernel=no,nosplash'
sudo wwctl node set n1 --kernelargs='"console=ttyS0,115200"'   # inner quotes keep the comma

sudo wwctl node unset n1 --image        # fall back to the profile value
sudo wwctl node set n1 --image=UNDEF    # same thing
sudo wwctl node unset n1 --tag=localtime
```

`wwctl node edit n1` opens the node's YAML in `$EDITOR`. It is the only way to
edit **resources** (arbitrary structured YAML used by overlays, e.g. `fstab`).

## Networks

Each node has one or more *network devices*, addressed by name (`default`,
`infiniband`, `vlan42`, ...).

```bash
# primary interface
sudo wwctl node set n1 \
  --netdev=eth0 --hwaddr=52:54:00:00:00:01 \
  --ipaddr=10.0.2.1 --netmask=255.255.252.0 --gateway=10.0.0.1

# a second network (e.g. InfiniBand)
sudo wwctl node set n1 --netname=infiniband --type=infiniband \
  --netdev=ib0 --ipaddr=10.0.3.1 --netmask=255.255.255.0

# a VLAN
sudo wwctl node set n1 --netname=vlan42 --type=vlan --netdev=vlan42 \
  --ipaddr=10.0.42.1 --netmask=255.255.252.0 \
  --nettagadd="vlan_id=42,parent_device=eth0"
```

The `--netdev` value is the interface name the node will end up with. Warewulf
also writes systemd/udev rules to rename the NIC to that name based on the MAC
address, so you can call it `eth0` even if the kernel would call it `enp1s0`.

**Network tags** are how you pass extra settings to the network overlays:

```bash
sudo wwctl node set n1 --nettagadd="DNS1=1.1.1.1"
sudo wwctl node set n1 --nettagadd="DNS2=1.0.0.1"
sudo wwctl node set n1 --nettagadd="DNSSEARCH=example.com"
```

Recognised tags include `DNS[0-9]*`, `DNSSEARCH`, `MTU`, `MASTER` (bond),
`vlan_id`, `parent_device`, `downdelay`, `updelay`, `miimon`, `mode`,
`xmit_hash_policy`, `cloned-mac-address`.

## Tags: your own metadata

Tags are arbitrary key/value pairs on a node. They are the cleanest way to feed
your own templates (lesson 7):

```bash
sudo wwctl node set n1 --tagadd="localtime=America/New_York"
sudo wwctl node set n1 --tagadd="role=compute"
wwctl node list --all n1 | grep -i tag
```

In a template you read them as `.Tags.localtime`, `.Tags.role`.

## Node discovery

If you do not know a node's MAC address (or have 200 nodes to rack), mark it
discoverable:

```bash
sudo wwctl node add n1 --ipaddr=10.0.2.1 --discoverable=true
```

When a machine with an unknown MAC boots against Warewulf, its MAC is written
into the **first discoverable node** (sorted lexically by cluster, then name),
and the discoverable flag is cleared. So add nodes in the order you want them
claimed, and set `--discoverable=false` when you are done.

> Discovery is a convenience, not a security control: anyone on the cluster
> network can claim a discoverable node.

## Backup and bulk load

```bash
sudo wwctl node export n1 > n1.yaml        # YAML for one node
sudo wwctl node import nodes.yaml          # bulk load (overwrites existing nodes)
```

> `wwctl node import` **fully overwrites** a node's settings, including fields
> missing from the file. Export first, edit, then import.

## Lab

1. On the head node, set the profile defaults from lesson 3:

```bash
sudo wwctl profile set -y default --image=rockylinux-9 \
  --netmask=255.255.252.0 --gateway=10.0.0.1
```

2. Add your node with its real MAC address (from lesson 2):

```bash
sudo wwctl node add n1 --ipaddr=10.0.2.1 --netdev=eth0 \
  --hwaddr=<MAC OF PC 2> --discoverable=false
```

3. Run `wwctl node list --all n1` and find three fields whose SOURCE is
   `default` (inherited) and one whose SOURCE is the node.
4. Run `sudo cat /etc/warewulf/nodes.conf` and match what you see to the CLI
   output.
5. Add a tag `role=lab` to n1 and confirm it appears in `wwctl node list --all`.
6. Set `--image=UNDEF` on n1 and check that it still resolves to `rockylinux-9`
   through the profile.
7. If you set `dhcp: template: static`, run `sudo wwctl configure dhcp` and
   confirm with `grep -i <MAC> /etc/dhcp/dhcpd.conf` that n1 now has a `host`
   stanza.

## Check yourself

<details><summary>A node boots with the wrong IP. Where do you look, in order?</summary>

`wwctl node list --net <node>` to see the interface config, then
`wwctl node list --all <node>` to see whether the value comes from the node or a
profile, then `wwctl overlay show NetworkManager ... --render=<node>` to see
what the node is actually being given.
</details>

<details><summary>What is the difference between a tag and a nettag?</summary>

A tag belongs to the node (`.Tags.foo`); a nettag belongs to one network
interface (`.NetDevs.<name>.Tags.foo`) and is consumed by the network overlays
for DNS, MTU, bonding and VLAN settings.
</details>

## Going deeper

- Cluster nodes: <https://warewulf.org/docs/v4.6.x/nodes/nodes.html>
- Profiles: <https://warewulf.org/docs/v4.6.x/nodes/profiles.html>
- Node networking: <https://warewulf.org/docs/v4.6.x/nodes/network.html>
