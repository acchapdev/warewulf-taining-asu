---
title: Taking over the real cluster
part: Operating
minutes: 45
order: 15
---

# Taking over the real cluster

**Goal:** a plan for the first weeks on the production system, and a list of
questions whose answers you cannot get from the lab.

## Mindset: read-only for two weeks

You are inheriting a system that works. Every change you make before you can
explain the current state is a change you cannot evaluate. Spend the first weeks
building a model of *this* cluster: what is in the registry, what is in the
overlays, how images are built, and who depends on what.

The lab taught you how Warewulf works. The production system will differ in
exactly the places where someone made a decision you would not have made.

## Day 1: capture the state

Run these read-only commands and save the output. This is your baseline, and
your first handover document.

```bash
# versions and platform
wwctl version; cat /etc/os-release; uname -r

# server configuration
cat /etc/warewulf/warewulf.conf
ls -la /etc/warewulf /etc/warewulf/ipxe /etc/warewulf/grub /etc/warewulf/keys

# the node registry
wwctl node list
wwctl node list --net
wwctl node list --ipmi
wwctl profile list
wwctl profile list --all
sudo cp /etc/warewulf/nodes.conf /tmp/nodes.conf.$(date +%F)

# images and overlays
wwctl image list --long
wwctl image kernels
wwctl overlay list
wwctl overlay list --path
sudo ls -la /var/lib/warewulf/overlays

# services and network
systemctl status warewulfd dhcpd tftp nfs-server --no-pager
ip -br addr; ip route
cat /etc/dhcp/dhcpd.conf
exportfs -v
firewall-cmd --list-services

# what the nodes are doing
wwctl node status
```

Look for these specifically:

- **Site overlays** in `/var/lib/warewulf/overlays/` — every one is a local
  decision. Read them all. They are where the undocumented behaviour lives.
- **Shadowed distribution overlays**: `wwctl overlay list` shows `SITE=true`
  for any overlay someone edited. Those copies will not receive upstream fixes.
- **Profiles**: how many, what they encode (hardware class? role? site?).
- **Image provenance**: is there a Dockerfile or build script, or was the image
  built by shelling in and typing `dnf install`? If the latter, the image is
  effectively undocumented — treat it as fragile.
- **Tags**: they usually encode site conventions (`role`, `cpus`, `localtime`).

## Questions for the outgoing admin

Write the answers down; this is the real handover.

**About the design**
1. Why is the network laid out this way? Is the provisioning network a separate
   VLAN or physically separate?
2. What is the boot mode (BIOS/UEFI), and is Secure Boot on?
3. Single-stage or two-stage (dracut) boot? Why?
4. Is `warewulf: secure` still the default? Is TLS on?
5. Where do node logs go, given `/var/log` is in RAM?
6. What is on local disk (scratch? swap?) and what is on NFS?

**About the images**
7. How is an image built and updated today — by hand, a script, CI?
8. What is in the image that is not in the vendor repo (local RPMs, drivers,
   GPU stack, MPI)?
9. How do you roll out a new image? Canary? Batches? Maintenance window?
10. How do you roll back?

**About the overlays**
11. Which overlays are site-specific and why?
12. Is anything generated from `nodes.conf` by a template (Slurm config, hosts,
    monitoring)? Who owns that template?
13. Are there secrets in overlays? Which ones, and who can fetch them?

**About operations**
14. What is backed up, where, and has a restore ever been tested?
15. What is the upgrade cadence, and what broke last time?
16. What monitoring exists, and what pages someone at 2 a.m.?
17. What is the known-issues list — the things that are broken but tolerated?

**About site deviations (where the cluster is not the upstream default)**
18. Is `dhcp: template` `default` or `static`? Is `dhcpd` on an isolated
    provisioning segment or shared with other machines?
19. The outgoing admin says disk provisioning is a custom script, not Ignition
    (no Ignition packages for Rocky 8, and heterogeneous hardware). Where is
    the script, which nodes run it, and how do you change a disk layout?
20. Are images built from a Containerfile, or edited in place with
    `wwctl image shell`? Where is the build source kept?

## Risk list: what usually bites a new owner

| Risk | Why it matters | What to do |
|------|----------------|------------|
| Undocumented site overlays | the real config lives here, not in the docs | read every file; write it down |
| Shadowed distribution overlays | upstream fixes silently hidden | `wwctl overlay list`, decide per overlay |
| Hand-built images | cannot be reproduced; upgrade is scary | write a Dockerfile/build script from the current image |
| Custom disk script instead of Ignition | not the documented path; no upstream fixes or docs | read it, document it, test it on a spare node |
| No tested backup of `nodes.conf` | lose the registry, lose the cluster | back it up today; test a restore |
| DHCP on a shared network | with the default template, a Warewulf restart can disrupt other machines | verify the VLAN/segment; `dhcp: template: static` if it must be shared |
| Secrets in overlays over HTTP | image/overlay download by anyone on the segment | asset keys, TLS, VLAN |
| Single head node | one disk failure takes the cluster down | document the rebuild procedure |
| Version drift between server and image | `warewulf-dracut`, `wwclient` mismatches | track versions in one place |
| Nobody else knows how it works | you become the single point of failure | this document is the fix |

## Your first changes, in order of safety

Safe, reversible, do them early:

1. Add a tag to a node and rebuild its overlays.
2. Add a test node to the registry (not racked) and render overlays for it.
3. Run `wwctl upgrade config --output-path=-` and read the diff — changes nothing.
4. Write the backup script and run it.
5. Take a canary node through an image rebuild under a *new* name.

Think hard, schedule a window, tell people:

6. Changing the default image.
7. Upgrading Warewulf.
8. Changing the provisioning network, DHCP range, or `ipaddr`.
9. Changing `warewulf: secure`, TLS, or Secure Boot.

## A 30/60/90 plan

- **30 days** — baseline captured; every site overlay read; images reproducible;
  backup tested; this document written; one canary image rollout done.
- **60 days** — Slurm config generated from `nodes.conf` (if not already);
  monitoring on `wwctl node status`; upgrade path tested on the lab; risks
  triaged.
- **90 days** — one planned upgrade completed; runbooks for add/remove node and
  image rollout written and used by someone else; on-call questions answerable
  from the document.

## Handover document template

Copy this into your notes and fill it in as you go.

```markdown
# Warewulf handover — <site>

## Versions
- Warewulf:        (wwctl version)
- Server OS:
- Node image(s):   (wwctl image list --long)

## Network
- Provisioning network / VLAN:
- Server ipaddr:
- DHCP range:
- Node address range:
- Boot mode (BIOS/UEFI), Secure Boot:
- Single-stage or dracut:

## Registry
- Profiles and what they mean:
- Naming convention:
- Tags in use:
- IPMI: configured? ipmiwrite?

## Images
- How built:
- Where the build source lives:
- Rollout procedure:
- Rollback procedure:

## Overlays
- Site overlays and their purpose:
- Overlays shadowing distribution overlays:
- Templates generated from nodes.conf:

## Site deviations from upstream
- DHCP template (default / static), provisioning segment isolated or shared:
- Disk provisioning (custom script, not Ignition): path, what it does, owner
- Image build source (Containerfile / script / hand-edited):

## Services on the head node
- Slurm: version, controller, config source
- NFS exports:
- Logging:
- Monitoring:

## Backups
- What / where / how often / last restore test:

## Known issues
-

## Contacts
-
```

## Final check

<details><summary>You find a site overlay called <code>host</code> in <code>/var/lib/warewulf/overlays/</code>. Why does that matter?</summary>

Before 4.6, a single `host` overlay was applied to the server for all services.
Modern Warewulf applies per-service overlays (`dhcpd`, `tftproot`, `nfsd`, ...).
A leftover `host` overlay means either the config was never migrated, or
`wwctl upgrade config` appended `host` to each service's `overlays` list to keep
it working. Either way, it is site-specific behaviour you need to read and
understand before you upgrade.
</details>

<details><summary>What is the single most valuable thing to back up?</summary>

`/etc/warewulf/nodes.conf`. Everything else can be rebuilt from the vendor repos
and your notes; the registry cannot.
</details>

## Going deeper

- Upgrading: <https://warewulf.org/docs/v4.6.x/server/upgrade.html>
- Configuration reference: <https://warewulf.org/docs/v4.6.x/server/configuration.html>
- `wwctl` reference: <https://warewulf.org/docs/v4.6.x/server/wwctl.html>
