---
title: Slurm on Warewulf
part: Operating
minutes: 60
order: 12
---

# Slurm on Warewulf

**Goal:** run a working two-node Slurm cluster on your Warewulf nodes, and know
which parts of Slurm are affected by stateless nodes.

## The layout

```
   head node (wwctl)                     compute nodes (n1, n2, ...)
   +---------------------------+         +---------------------------+
   | slurmctld                 |  munge  | slurmd                    |
   | munge                     |<------->| munge                     |
   | slurm.conf, munge.key     |  6817   | slurm.conf, munge.key     |
   +---------------------------+         +---------------------------+
```

Warewulf knows nothing about Slurm. Slurm is just software you install in the
image and configure with overlays. The two things that must be right:

1. **`munge.key` and `slurm.conf` are identical** on the controller and every
   node.
2. **The `munge` (and `slurm`) user has the same UID** on the controller and
   every node — otherwise Munge refuses to authenticate.

## Step 1 — the image gets the software

```bash
sudo wwctl image exec rockylinux-9 -- /usr/bin/dnf -y install \
  slurm slurm-slurmd slurm-slurmctld munge
```

(On the head node, install the same packages from the OS repos or from your
site's Slurm build — the versions must match the image's.)

## Step 2 — the UID problem: syncuser

If the `munge` user is created by the package on the head node and inside the
image, the UIDs may differ. Fix it with syncuser:

```bash
sudo wwctl image syncuser rockylinux-9
sudo wwctl image build rockylinux-9
```

Check it worked:

```bash
wwctl image exec rockylinux-9 -- id munge
id munge          # on the head node — the numbers must match
```

## Step 3 — ship the config with overlays

Two files, two different treatments:

**`munge.key` is a secret.** Do not template it — import it:

```bash
sudo wwctl overlay create slurm
sudo wwctl overlay import --parents slurm /etc/munge/munge.key
sudo wwctl overlay chown slurm /etc/munge/munge.key munge munge
sudo wwctl overlay chmod slurm /etc/munge/munge.key 0400
```

**`slurm.conf` should be generated from `nodes.conf`.** This is the Warewulf way:
one source of truth for the node list, no hand-maintained duplicate.

```bash
sudo wwctl overlay edit slurm /etc/slurm/slurm.conf.ww
```

```gotemplate
{{/* wwdoc: slurm.conf generated from the Warewulf node registry */ -}}
ClusterName={{ .ClusterName | default "cluster" }}
SlurmctldHost={{ .Tags.slurmctld | default "wwctl" }}
SlurmUser=slurm
MungeUser=munge

ProctrackType=proctrack/cgroup
TaskPlugin=task/cgroup
SelectType=select/cons_tres
SelectTypeParameters=CR_Core_Memory
SchedulerType=sched/backfill
ReturnToService=2
SlurmctldPidFile=/run/slurmctld.pid
SlurmdPidFile=/run/slurmd.pid
SlurmdSpoolDir=/var/spool/slurmd
StateSaveLocation=/var/spool/slurmctld
SlurmctldLogFile=/var/log/slurm/slurmctld.log
SlurmdLogFile=/var/log/slurm/slurmd.log

{{- range $name, $node := .AllNodes }}
NodeName={{ $name }} NodeAddr={{ (index $node.NetDevs "default").Ipaddr }} \
  CPUs={{ $node.Tags.cpus | default 2 }} \
  RealMemory={{ $node.Tags.realmemory | default 3500 }} State=UNKNOWN
{{- end }}

PartitionName=debug Nodes=ALL Default=YES MaxTime=INFINITE State=UP
```

Notes on the template:

- Every node's `slurm.conf` lists **all** nodes, including itself — that is what
  Slurm expects, and it is why generating the file from `.AllNodes` is the right
  move.
- `CPUs` and `RealMemory` are per-node facts. Put them in tags:
  `wwctl node set n1 --tagadd cpus=4 --tagadd realmemory=7000`.
- `SlurmctldHost` comes from a tag on the profile so every node agrees.

Then add both overlays to the nodes. `munge.key` must exist **before** `munge`
starts, so put `slurm` in the **system** overlays:

```bash
sudo wwctl profile set -y default \
  --system-overlays="wwinit,wwclient,fstab,hostname,ssh.host_keys,systemd.netname,NetworkManager,slurm" \
  --runtime-overlays="hosts,ssh.authorized_keys"
sudo wwctl overlay build
```

Check what a node will get before you reboot anything:

```bash
wwctl overlay show slurm etc/slurm/slurm.conf.ww --render=n1
```

## Step 4 — the controller

On the head node, generate the same `slurm.conf` (from the same template, or by
hand — but keep them identical) and start the services:

```bash
sudo systemctl enable --now munge slurmctld
sinfo
```

Reboot the nodes (`wwctl power cycle n1 n2`), then:

```bash
sinfo                     # n1 and n2 should appear, then go idle
srun -N2 hostname         # a two-node job
```

## Stateless gotchas

These are the things that bite people moving Slurm onto Warewulf nodes.

| Issue | What happens | Fix |
|-------|--------------|-----|
| `/var/log` is in RAM | node logs vanish on reboot; a crashed node leaves nothing | forward logs to a central syslog, or mount a local disk |
| `/var/spool/slurmd` is in RAM | fine, but slurmd state is lost on reboot | expected; keep `SlurmdSpoolDir` on tmpfs and let nodes come back `UNKNOWN` → `IDLE` |
| `munge` UID mismatch | `slurmd: Munge: error: Invalid credential` | `wwctl image syncuser` |
| `slurm.conf` drift | controller and nodes disagree; nodes go `DOWN` | generate it from `nodes.conf` |
| Time skew | jobs fail authentication | enable the `chrony` overlay (it uses the Warewulf IP by default) |
| Node names | Slurm node names must match the Warewulf node names exactly | name Warewulf nodes the way Slurm expects (`n1`, not `node-01.lab`) |
| Epilog/prolog scripts | must exist on the node | ship them in the overlay |
| `slurmd` not started | the image may not enable it | `wwctl image exec rockylinux-9 -- systemctl enable slurmd` |
| cgroups | modern Slurm needs cgroup v2 | check `stat -fc %T /sys/fs/cgroup` on a node |

## Alternative: generate `slurm.conf` from the CLI

If you would rather not template, `wwctl` can emit the registry as YAML/JSON and
you can generate `slurm.conf` with a script:

```bash
wwctl node list --yaml > nodes.yaml
wwctl node list --json | jq -r '...'
```

Both work. The template has the advantage that it is rebuilt and shipped by the
same mechanism as everything else.

## Lab

1. Install Slurm and Munge in the image; run `wwctl image syncuser`.
2. Create the `slurm` overlay with `munge.key` (imported) and `slurm.conf.ww`
   (template). Add the tag `cpus` and `realmemory` to your nodes.
3. Render the template for n1 and read it carefully. Fix anything odd.
4. Build overlays, reboot the nodes, start `slurmctld` and `munge` on the head.
5. `sinfo`, then `srun -N2 hostname`. If it fails, `wwctl ssh n1 journalctl -u
   slurmd -n 50` is your first stop.

## Check yourself

<details><summary>Why must <code>munge.key</code> be in the system overlay, not the runtime overlay?</summary>

Because `munge` starts during boot and needs the key before it can authenticate.
The runtime overlay is applied later and re-applied every 60 s; the system
overlay is in place before services start.
</details>

<details><summary>A node reboots and comes back <code>DOWN</code> in `sinfo` after you changed `slurm.conf`. Why?</summary>

The controller's and the node's `slurm.conf` disagree, or the node's copy was
never rebuilt. Rebuild overlays, reboot the node, and run `scontrol reconfigure`
on the controller. Generating both from the same template prevents this.
</details>

## Going deeper

- Overlays (chrony, syncuser): <https://warewulf.org/docs/v4.6.x/overlays/overlays.html>
- Syncuser: <https://warewulf.org/docs/v4.6.x/images/syncuser.html>
- Slurm documentation: <https://slurm.schedmd.com/documentation.html>
