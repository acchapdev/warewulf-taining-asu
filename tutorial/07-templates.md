---
title: Templates
part: Core
minutes: 60
order: 7
---

# Templates

**Goal:** write a `.ww` template that turns `nodes.conf` data into per-node
configuration, and debug it without rebooting anything.

This is the lesson that makes you dangerous. Once you can write templates, you
can generate any config file on any node from a single source of truth.

## The engine

Templates use Go's `text/template`, plus the [Sprig](https://masterminds.github.io/sprig/)
function library, plus a handful of Warewulf-specific functions.

```gotemplate
{{ .Id }}                                  {{/* a value */}}
{{ if eq .Tags.role "gpu" }}...{{ end }}   {{/* condition */}}
{{ range $name, $dev := .NetDevs }}...{{ end }}   {{/* loop */}}
{{ .Kernel.Args | join " " }}              {{/* pipeline */}}
```

Whitespace control matters — `{{-` and `-}}` trim surrounding whitespace, which
is how you avoid blank lines in generated files.

## The data you get

Every template is rendered **for one node**. The full list is in the `debug`
overlay's `tstruct.md.ww`; render it for your node to see real values:

```bash
wwctl overlay show debug tstruct.md.ww --render=n1
```

The fields you will use most:

| Expression | Meaning |
|------------|---------|
| `.Id` | node name (`n1`) |
| `.Hostname` | hostname (defaults to the node name) |
| `.ClusterName` | optional cluster grouping |
| `.ImageName` | image assigned to the node |
| `.Tags.foo` | your node tags |
| `.NetDevs` | map of network devices: `.Ipaddr`, `.Netmask`, `.Gateway`, `.Hwaddr`, `.Device`, `.Type`, `.Tags` |
| `.Ipmi` | BMC settings: `.Ipaddr`, `.UserName`, `.Password` |
| `.Kernel.Args` | list of kernel arguments |
| `.Resources` | arbitrary structured YAML from `wwctl node edit` |
| `.AllNodes` | every node in the registry (for `/etc/hosts`, `slurm.conf`, ...) |
| `.Profiles` | profiles the node belongs to |
| `.Warewulf.Port` | server HTTP port |
| `.Nfs.ExportsExtended` | NFS exports configured on the server |
| `.BuildHost`, `.BuildTime`, `.Overlay` | where and when this was built |

## Warewulf's own functions

| Function | Use |
|----------|-----|
| `file "/path"` | redirect the rest of the template into another output file (repeatable) |
| `softlink "/target"` | make the output a symlink to this target |
| `ImportLink "/etc/localtime"` | make the output a symlink to the same target as this server symlink |
| `Include "/path"` | inline a file from the server (relative paths are under `/etc/warewulf`) |
| `IncludeFrom $.ImageName "/etc/passwd"` | inline a file from inside the image |
| `IncludeBlock "/etc/hosts" "# stop"` | inline a file up to a marker line |
| `abort` | stop and write nothing (use when required data is missing) |
| `basename`, `readlink`, `inc`, `dec` | small helpers |
| `nobackup` | don't keep a `.bak` of the replaced file |
| `UniqueField ":" 0` | de-duplicate lines by a field (used by `syncuser`) |
| `SystemdEscape`, `SystemdEscapePath` | escape names for systemd units |
| `IgnitionJson` | emit Ignition JSON from the node's disk config |

Sprig adds the usual suspects: `join`, `split`, `default`, `upper`, `lower`,
`trim`, `list`, `dict`, `hasKey`, `quote`, `printf`, `b64enc`, `toJson`, ...

## Worked example 1 — a per-node `/etc/motd`

```bash
sudo wwctl overlay create motd
sudo wwctl overlay edit motd /etc/motd.ww
```

```gotemplate
{{- $primary := index .NetDevs "default" -}}
Welcome to {{ .Id }} ({{ .ImageName }})
Address:  {{ $primary.Ipaddr }}
Role:     {{ .Tags.role | default "unspecified" }}
Built:    {{ .BuildTime }} on {{ .BuildHost }}
```

Test it without booting:

```bash
wwctl overlay show motd /etc/motd.ww --render=n1
```

If a field is missing you get `<no value>` — that is your signal to add the tag
or use `default`.

## Worked example 2 — one template, several files

`file` redirects the output. Everything before the first `file` call is
discarded, so start with it:

```gotemplate
{{- file "/etc/profile.d/cluster.sh" -}}
export WW_NODE={{ .Id }}
export WW_ROLE={{ .Tags.role | default "compute" }}
{{- if eq .Tags.role "gpu" }}
export CUDA_VISIBLE_DEVICES=0,1,2,3
{{- end }}

{{- file "/etc/ww-node" -}}
node={{ .Id }}
image={{ .ImageName }}
```

One template, two files, both rendered per node.

## Worked example 3 — a list from `.AllNodes`

This is the pattern behind `/etc/hosts` and, in lesson 12, `slurm.conf`:

```gotemplate
{{- range $name, $node := .AllNodes }}
{{- $ip := (index $node.NetDevs "default").Ipaddr }}
{{ $ip }}  {{ $name }}
{{- end }}
```

(Go templates iterate maps in sorted key order, so the output is stable.)

## Conditional files

If a file only makes sense for some nodes, do not write an empty one — `abort`:

```gotemplate
{{- $key := Include (printf "/srv/keys/%s/keytab" .Id) -}}
{{- if eq $key "" -}}
{{ abort }}
{{- else -}}
{{ $key }}
{{- end -}}
```

## Documenting a template

Add comments so the next person (and `wwctl overlay info`) understands it:

```gotemplate
{{/* wwdoc: Per-node motd showing address and role */}}
{{/* .Tags.role: node role, used for the banner */}}
```

```bash
wwctl overlay info motd etc/motd.ww              # variables used (4.6.5+)
wwctl overlay info --node n1 --render motd etc/motd.ww
```

## Host templates

Warewulf's own service configs are rendered the same way, from *host* overlays
for the server itself. To see exactly what will be written to
`/etc/dhcp/dhcpd.conf` before you run `wwctl configure dhcp`:

```bash
wwctl overlay show dhcpd etc/dhcp/dhcpd.conf.ww --render-host
```

The same works for `tftproot`, `nfsd`, `hosts` and the rest. Reading
`dhcpd.conf.ww` also shows what `dhcp: template: static` changes: the
`host <node>-<netdev> { hardware ethernet ...; fixed-address ...; }` stanzas at
the bottom are emitted only for that template (lesson 2). If you need different
DHCP behaviour, copy the overlay to a site overlay and edit it there.

## Debugging checklist

1. `wwctl overlay show <overlay> <file>.ww --render=<node>` — render it. 90% of
   problems are visible here.
2. `<no value>` → the field or tag does not exist on that node.
3. Template error → read the line number; usually a missing `end` or a wrong
   function name.
4. Renders fine but the node is unchanged → `wwctl overlay build <node>`, then
   `wwctl ssh <node> systemctl reload wwclient` (or reboot).
5. Whitespace/blank lines → use `{{-` and `-}}`.
6. Check the file landed where you think: `zcat .../__RUNTIME__.img.gz | cpio -t`.

## Lab

1. Do worked example 1. Add `--tagadd="role=lab"` to n1 and re-render.
2. Do worked example 2 and confirm both files appear in the built overlay:

```bash
sudo wwctl overlay build n1
sudo zcat /var/lib/warewulf/provision/overlays/n1/__RUNTIME__.img.gz | cpio -t
```

3. Write a template `/etc/hostname.ww` in your own overlay that outputs
   `{{ .Id }}.lab` and render it. (Then delete it — the `hostname` overlay
   already does this properly.)
4. Render `debug tstruct.md.ww` for n1 and find three fields you did not know
   existed.

## Check yourself

<details><summary>What is the difference between <code>Include</code> and <code>IncludeFrom</code>?</summary>

`Include` reads a file from the **Warewulf server** (relative paths resolve under
`/etc/warewulf`). `IncludeFrom` reads a file from **inside the node's image**
(`{{ IncludeFrom $.ImageName "/etc/passwd" }}`).
</details>

<details><summary>Why does <code>{{ .Tags.role }}</code> print <code>&lt;no value&gt;</code> for some nodes?</summary>

Because the tag is not set on that node. Use `{{ .Tags.role | default "compute" }}`
or guard it with `if`.
</details>

<details><summary>You need the same file on every node, but with a different value per node. One template or many?</summary>

One template. That is the whole point: one template, rendered per node from
`nodes.conf`.
</details>

## Going deeper

- Templates reference: <https://warewulf.org/docs/v4.6.x/overlays/templates.html>
- Go `text/template`: <https://pkg.go.dev/text/template>
- Sprig functions: <https://masterminds.github.io/sprig/>
