---
title: Troubleshooting
part: Operating
minutes: 45
order: 14
---

# Troubleshooting

**Goal:** a repeatable method for "node X will not boot", and a memory of where
each failure lives.

## The method: localise first

Do not guess. Ask *how far did it get?* — the boot chain is linear, so the last
thing that worked tells you where to look.

```
firmware -> DHCP -> TFTP -> iPXE -> kernel -> image -> overlays -> systemd -> services
           ^^^^^^    ^^^^    ^^^^    ^^^^^^   ^^^^^   ^^^^^^^^
           server    server  server  server   server  server
```

Everything up to `systemd` is served by the head node, so a failure there is
usually a *server* problem. A failure after `systemd` is a *node* problem.

Three questions, in order:

1. **Does the server think the node exists?** `wwctl node list --net <node>`
2. **Did the node reach the server?** `journalctl -u warewulfd -f` while it boots
3. **How far did it get?** `wwctl node status`, or the node's console

## Server-side checks

```bash
systemctl status warewulfd dhcpd tftp nfs-server --no-pager
journalctl -u warewulfd -n 100 --no-pager
ss -lntup | grep -E '9873|9874|:67|:69|:2049'

# what the node would be served right now
curl -sS http://10.0.0.1:9873/ipxe/<node-mac> | head -30
curl -sS -o /dev/null -w '%{http_code}\n' http://10.0.0.1:9873/kernel/<node-mac>

# the generated service configs
cat /etc/dhcp/dhcpd.conf
ls -l /var/lib/tftpboot/warewulf/
exportfs -v
```

More verbosity from the daemon:

```bash
echo "OPTIONS=--debug" | sudo tee -a /etc/default/warewulfd
sudo systemctl restart warewulfd
```

(Or `WAREWULFD_LOGLEVEL=30` in `/etc/default/warewulfd` to *reduce* noise.)

## The ten failures you will actually meet

### 1. Node gets no DHCP address

- `dhcpd` not running, or bound to the wrong interface.
- `dhcp: range start/end` outside `network`/`netmask` — `dhcpd` refuses to start.
- Another DHCP server on the same segment.
- Using `dhcp: template: static` and adding a node without re-running
  `wwctl configure dhcp` — the new MAC has no `host` stanza in `dhcpd.conf`, so
  `dhcpd` ignores it. Check `grep -i <mac> /etc/dhcp/dhcpd.conf`, then
  `sudo wwctl configure dhcp`.
- Check: `journalctl -u dhcpd`, `tcpdump -ni <nic> port 67 or port 68`.

### 2. DHCP works, TFTP times out

- `tftp` not enabled: `systemctl enable --now tftp`.
- firewalld: `firewall-cmd --add-service=tftp`.
- SELinux labels: `sudo restorecon -Rv /var/lib/tftpboot/`.
- The iPXE binary for that architecture is missing from
  `/var/lib/tftpboot/warewulf/` — check the `tftp: ipxe:` map in `warewulf.conf`.
  A BIOS machine needs `undionly.kpxe`; a UEFI machine needs the `.efi`.

### 3. iPXE says "Nothing to boot" / no such file

- The node's MAC is not in `nodes.conf`, or the node has no image.
  `wwctl node list --net n1` and `journalctl -u warewulfd` will show the request
  arriving with an unknown MAC.
- On an IPv6-only network, iPXE only starts DHCPv6 if the router advertisement
  sets the M or O flag (see `dhcp: ra` in `warewulf.conf`).

### 4. Kernel loads, then panic or dracut emergency shell

- Kernel arguments: `wwctl node list --all n1 | grep -i kernel`.
- Image problem (missing modules, bad initramfs): boot with
  `--kernelargs="rd.shell rd.debug log_buf_len=1M"` and read the output.
- For two-stage boots: the `warewulf-dracut` package inside the image must match
  the server version, and the initramfs must be rebuilt after updating it.

### 5. Node boots but has no network

- Interface name: the node's NIC is renamed by `systemd.netname`/`udev.netname`
  from the MAC. If `--hwaddr` is wrong, the rename does not happen and the
  network config targets a device that does not exist.
- Overlay missing from the node's system overlays (e.g. `NetworkManager` for EL).
- Render it: `wwctl overlay show NetworkManager etc/NetworkManager/system-connections/ww4-managed.ww --render=n1`.

### 6. Node boots, but a config file is old or missing

- Is the file in the **runtime** overlay? Then `wwctl overlay build`, then
  `wwctl ssh n1 systemctl reload wwclient`.
- Is it in the **system** overlay? Then the node needs a reboot.
- Is the overlay actually assigned?
  `wwctl node list --all n1 | grep -i overlay`.
- Did the build fail? `wwctl overlay build n1` prints errors.

### 7. Overlay edits seem to be ignored

- Site overlay shadowing: `wwctl overlay list` — a `SITE=true` overlay hides the
  distribution one completely (lesson 6).
- Autobuild is unreliable: always run `wwctl overlay build` explicitly.

### 8. Node hangs at boot after adding an overlay file

- You targeted `/bin`, `/sbin`, `/lib` or `/lib64`. On merged-`/usr` distros
  that replaces a symlink with a real directory and breaks the system (often at
  `switch_root` in a two-stage boot). Move the file to `/usr/...`.
- Or a script in `/warewulf/wwinit.d/` exited non-zero — that stops the boot by
  design.

### 9. `wwctl ssh` or `wwctl power` fails

- `wwctl ssh` needs the SSH host keys and root's authorized keys to match what
  the node has: `wwctl configure ssh` then rebuild overlays.
- `wwctl power` is IPMI: test with `ipmitool` directly (lesson 10).

### 10. Slurm nodes go DOWN

- `munge` UID mismatch → `wwctl image syncuser`.
- `slurm.conf` disagreement → regenerate from the template.
- Clock skew → enable the `chrony` overlay.

## Collecting evidence

```bash
sudo dnf -y install warewulf-sos     # 4.6.1+
sudo sos report                      # includes Warewulf config and logs
```

On a node, before it is rebooted (its logs are in RAM):

```bash
journalctl -b > /tmp/node-journal.txt
wwctl ssh n1 cat /proc/cmdline
```

## The first five minutes of an outage

1. `wwctl node status` — is it one node or all of them?
2. `systemctl status warewulfd dhcpd tftp` — is the server healthy?
3. `df -h /var/lib/warewulf /var/lib/tftpboot` — did a disk fill up?
4. `journalctl -u warewulfd --since "10 min ago"` — what is it saying?
5. If one node: `wwctl node list --all <node>` — what changed?

## Lab

1. Pick three failures from the list above and reproduce them on your lab:
   wrong MAC, missing image, an overlay file under `/lib64`. Fix each one.
2. Time yourself. The goal is not to memorise the fix, it is to recognise the
   symptom in under a minute.

## Check yourself

<details><summary>Node boots to a login prompt but <code>/etc/hosts</code> is missing the new node n9. What do you check?</summary>

`hosts` is a runtime overlay generated from `.AllNodes`. Check `wwctl overlay
build`, that `hosts` is in the runtime overlays, and that the node has reloaded
`wwclient`.
</details>

<details><summary>All nodes fail at TFTP at once. What is the most likely cause?</summary>

Something on the server: `tftp` stopped, firewalld reloaded without the service,
or an SELinux relabel after an upgrade. Check the server before touching nodes.
</details>

## Going deeper

- Troubleshooting: <https://warewulf.org/docs/v4.6.x/troubleshooting/troubleshooting.html>
- Bootloaders: <https://warewulf.org/docs/v4.6.x/server/bootloaders.html>
