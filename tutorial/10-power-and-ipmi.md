---
title: Power, BMC and IPMI
part: Operating
minutes: 30
order: 10
---

# Power, BMC and IPMI

**Goal:** power-cycle and console into a node from the head node, without
walking to the rack.

## Why this matters more than it sounds

Re-provisioning a node means rebooting it. On a real cluster the nodes are in
another room (or another building), so **remote power control is how you deploy**.
Every serious Warewulf workflow ends with `wwctl power cycle n1` or
`wwctl power on n[1-10]`.

## Configure it

IPMI settings cascade like everything else: set the common parts on a profile,
the address per node.

```bash
sudo wwctl profile set -y default \
  --ipminetmask=255.255.255.0 \
  --ipmiuser=admin \
  --ipmipass='s3cret' \
  --ipmiinterface=lanplus \
  --ipmiwrite

sudo wwctl node set n1 --ipmiaddr=192.168.2.1
wwctl node list --ipmi
```

- `--ipmiinterface=lanplus` is IPMI over LAN (the modern default).
- `--ipmiwrite` makes the `wwinit` overlay **write this configuration into the
  BMC at boot** (address, user, password). Convenient for a fleet, dangerous if
  you get it wrong — you can lock yourself out of a BMC. On an existing
  production cluster, check what is set before you change anything.
- IPMI VLAN and serial-over-LAN bit rate can be set with tags:
  `--ipmitagadd vlan=42`, `--ipmitagadd bit-rate=115.2`.

## Use it

```bash
wwctl power status n[1-4]
wwctl power on n1
wwctl power off n1
wwctl power cycle n1        # off, wait, on
wwctl power reset n1        # hard reset
wwctl power soft n1         # ACPI shutdown request

wwctl node console n1       # serial-over-LAN console (Ctrl-E to exit)
wwctl node sensors n1       # temperature, fans, PSU readings
```

`wwctl node console` is how you watch a node boot when it is headless. It is
also the only way to see early firmware/PXE output on many servers.

## How it works under the hood

Warewulf renders command templates from `/usr/share/warewulf/bmc/` and runs
`ipmitool`. When something fails, drop down to `ipmitool` directly — the error
messages are better:

```bash
ipmitool -I lanplus -H 192.168.2.1 -U admin -P 's3cret' chassis power status
ipmitool -I lanplus -H 192.168.2.1 -U admin -P 's3cret' sol activate
```

If `ipmitool` works and `wwctl power` does not, the node's IPMI fields are wrong
— check `wwctl node list --all n1 | grep -i ipmi`.

## Security

BMC credentials are stored **in plaintext** in `nodes.conf`. Treat that file as
a secret:

```bash
sudo chmod 600 /etc/warewulf/nodes.conf
sudo chown root:root /etc/warewulf/nodes.conf
```

BMCs are also notoriously weak: put them on a separate management VLAN, never
expose them to the internet, and change default credentials.

## Lab

- **Vagrant lab (Path B):** this is where it shines. `vagrant init-warewulf` sets
  up `virtualbmc` so the two node VMs have fake BMCs:

```bash
vagrant ssh wwctl
sudo wwctl power off n1
sudo wwctl power status n1
sudo wwctl power on n1
sudo wwctl node console n1
```

- **Real hardware (Path A):** if PC 2 has a BMC (most servers do, desktops do
  not), configure it and try `wwctl power status n1`. Desktops usually have no
  BMC — that is fine, you just power them by hand.

## Check yourself

<details><summary>What does <code>--ipmiwrite</code> actually do?</summary>

It makes the `wwinit` overlay push the configured IPMI address, netmask, user
and password into the node's BMC during boot. Without it, Warewulf only *uses*
the BMC settings, it does not change the BMC.
</details>

<details><summary>You set <code>--ipmiaddr</code> to the wrong address and ran <code>wwctl power on</code>. What happens?</summary>

The command fails (or times out) because nothing answers at that address. If
`--ipmiwrite` is also set, the next boot of that node may reconfigure its BMC to
the wrong address — which is why you check `wwctl node list --ipmi` before
power-cycling a fleet.
</details>

## Going deeper

- IPMI: <https://warewulf.org/docs/v4.6.x/nodes/ipmi.html>
