---
title: OS images
part: Core
minutes: 50
order: 4
---

# OS images

**Goal:** import a bootable image, poke around inside it, and understand what
"bootable" means here.

## What an image is

An image is just a directory tree — a chroot — on the server:

```
/var/lib/warewulf/chroots/rockylinux-9/
└── rootfs/
    ├── bin -> usr/bin
    ├── boot/
    ├── etc/
    ├── usr/
    └── ...
```

It is *mutable*. You edit it with `wwctl image shell` or `wwctl image exec`, the
same way you would edit a container. When it is ready, `wwctl image build` packs
it into a compressed archive that nodes download at boot.

Two consequences:

- **The image is the OS.** Anything installed here appears on every node using
  it, after a reboot.
- **The image is not your configuration.** Per-node or cluster-wide config
  belongs in overlays (lessons 6–7), because overlays are rendered per node and
  can change without rebuilding a multi-gigabyte image.

## Bootable images

Most Docker Hub images are **not** bootable: no kernel, no init system. Use the
images the Warewulf project maintains, which are built to boot:

- `docker://ghcr.io/warewulf/warewulf-rockylinux:9`
- `docker://ghcr.io/warewulf/warewulf-rockylinux:8`
- `docker://ghcr.io/warewulf/warewulf-debian:12`
- `docker://ghcr.io/warewulf/warewulf-alpine:3.20`
- `docker://ghcr.io/warewulf/warewulf-suse:15.6`

They are also good base images for your own.

## Import

```bash
sudo wwctl image import --build docker://ghcr.io/warewulf/warewulf-rockylinux:9 rockylinux-9
```

- The first argument is the source: `docker://` registry, a local `.tar` OCI
  archive, a `.sif` file, or a local directory.
- The second is the name you will use everywhere else (`--image rockylinux-9`).
- `--build` packs it immediately. Without it you must run `wwctl image build`
  later — and a node cannot boot an unbuilt image.

Private registries and proxies:

```bash
wwctl image import --username me --password secret docker://registry.example.com/os:1 myos
export HTTPS_PROXY=http://proxy.example.com:3128   # honoured during import
```

> **4.5 note:** the command was `wwctl container import` before 4.6.0. Same
> arguments, same behaviour.

## Inspect

```bash
wwctl image list
wwctl image list --long          # kernel version, size, node count
wwctl image kernels              # which kernels exist in which image
```

`wwctl image kernels` matters because **the kernel must be inside the image**
(as of 4.6). If an image has several kernels, pick one per node:

```bash
wwctl node set n1 --kernelversion=5.14.0-427.40.1.el9_4
```

## Modify

Interactive shell, like `chroot`:

```bash
sudo wwctl image shell rockylinux-9
[warewulf:rockylinux-9] /# dnf -y install vim tmux
[warewulf:rockylinux-9] /# exit
```

One-off command:

```bash
sudo wwctl image exec rockylinux-9 -- /usr/bin/dnf -y install apptainer
```

Bind a directory from the server (useful for installing locally built RPMs):

```bash
sudo wwctl image shell --bind /var/lib/mock/result:/mnt rockylinux-9
[warewulf:rockylinux-9] /# dnf -y install /mnt/warewulf-dracut-*.rpm
```

Both `shell` and `exec` rebuild the image automatically if anything changed
(use `--build=false` to skip). `/etc/resolv.conf` from the server is mounted
into the image by default (`image mounts` in `warewulf.conf`), which is why
`dnf` works inside.

## Lab: build an image from a Containerfile (the production way)

`wwctl image shell` is fine while learning and for a quick fix. For an image you
have to maintain, define it in a Containerfile kept in git and build it with
podman. Then the image is reproducible, a change to it is a reviewable diff, and
the next admin can rebuild it. This lab builds `rockylinux-9-custom` from the
stock Rocky 9 base and adds one package, `htop`, so you can prove the result.

Prerequisites: podman installed on the head node (`podman --version` prints
something like `podman version 5.x`). You do **not** need the base image
imported first — podman pulls it from the registry as part of the build.

Expected output below is trimmed with `…` where the exact text varies (package
versions, dates, sizes, temporary paths). The lines that matter are shown
verbatim.

### Step 1 — Make a directory for the recipe

```bash
mkdir -p ~/warewulf-images/rockylinux-9-custom
cd ~/warewulf-images/rockylinux-9-custom
pwd
```

Expected:

```text
/home/<you>/warewulf-images/rockylinux-9-custom
```

No other output. Keep this directory in git later (lesson 15) — the Containerfile
is the file the next admin needs.

### Step 2 — Write the Containerfile

```bash
cat > Containerfile <<'EOF'
FROM ghcr.io/warewulf/warewulf-rockylinux:9

RUN dnf -y install htop \
    && dnf clean all
EOF
cat Containerfile
```

Expected — `cat` prints the file back exactly as written:

```text
FROM ghcr.io/warewulf/warewulf-rockylinux:9

RUN dnf -y install htop \
    && dnf clean all
```

The base must be a **bootable** Warewulf image (see above), not an arbitrary
Docker Hub image — a plain `rockylinux:9` has no kernel or init system and will
never boot as a node.

### Step 3 — Build it with podman

```bash
podman build . --file Containerfile --tag localhost/rockylinux-9-custom:latest
```

Expected (first run pulls the base image, so this can take several minutes;
later runs are cached and fast):

```text
STEP 1/2: FROM ghcr.io/warewulf/warewulf-rockylinux:9
…
STEP 2/2: RUN dnf -y install htop && dnf clean all
…
Successfully tagged localhost/rockylinux-9-custom:latest
```

On an arm64 laptop building for x86_64 nodes, add `--platform linux/amd64`
(lesson 2, MacBook notes) — otherwise podman builds an arm64 image your nodes
cannot boot.

### Step 4 — Mount the built image

`wwctl image import` takes a plain directory, not a container image. Mount the
built image and save the path in a variable so the next step uses the same one:

```bash
MOUNT="$(podman image mount localhost/rockylinux-9-custom:latest)"
echo "$MOUNT"
ls "$MOUNT"
```

Expected:

```text
/var/tmp/containers/…/userdata/…   ← path varies; copy it, don't type it
bin  boot  dev  etc  home  lib  lib64  media  mnt  opt  proc  root  run  sbin  srv  sys  tmp  usr  var
```

The `…` path is a podman-managed mountpoint. Do not unmount it yet — step 5
reads from it, and unmounting first is the most common way to break this lab.

### Step 5 — Import it into Warewulf and build the bootable archive

```bash
sudo wwctl image import --build "$MOUNT" rockylinux-9-custom
```

Expected (the `dnf`/`podman` progress is gone; only Warewulf's own lines remain):

```text
Building image: rockylinux-9-custom
Created image for rockylinux-9-custom: /var/lib/warewulf/provision/images/rockylinux-9-custom.img
Compressed image for rockylinux-9-custom: /var/lib/warewulf/provision/images/rockylinux-9-custom.img.gz
```

`--build` packs the chroot into the `.img.gz` nodes download at boot. Without
it you would need a separate `wwctl image build rockylinux-9-custom` before
any node could use it.

### Step 6 — Unmount the container image

```bash
podman image unmount localhost/rockylinux-9-custom:latest
```

Expected: no output, exit status 0. Warewulf already copied the files into
`/var/lib/warewulf/chroots/rockylinux-9-custom/rootfs`, so the mount is no
longer needed.

### Step 7 — Verify the package really landed

```bash
wwctl image list --long
sudo wwctl image exec rockylinux-9-custom -- rpm -q htop
```

Expected:

```text
IMAGE NAME            NODES   KERNEL VERSION          CREATION TIME         MODIFICATION TIME       SIZE
rockylinux-9-custom   0       5.14.0-…el9_4           <date>                <date>                  <size>
```

```text
htop-3.3.0-…el9.x86_64
```

The kernel version, dates and size vary. What must not vary: the image is
listed, and `rpm -q htop` succeeds — if it prints
`package htop is not installed`, the import picked up a stale or wrong mount.

### Step 8 — Rebuild from scratch (the payoff)

Change the recipe — add `vim-enhanced` to the `RUN` line — then rebuild and
re-import:

```bash
podman build . --file Containerfile --tag localhost/rockylinux-9-custom:latest
MOUNT="$(podman image mount localhost/rockylinux-9-custom:latest)"
sudo wwctl image import --build --force "$MOUNT" rockylinux-9-custom
podman image unmount localhost/rockylinux-9-custom:latest
sudo wwctl image exec rockylinux-9-custom -- rpm -q vim-enhanced
```

Expected: the same three `Building image:` / `Created image for:` /
`Compressed image for:` lines as step 5, then a package line such as
`vim-enhanced-9.0.…el9.x86_64`. `--force` is required because the name already
exists; without it the import fails with
`image name exists, specify --force, --update, or choose a different name`.

That loop — edit a text file, rebuild, re-import — is the whole point. A shell
session in `wwctl image shell` leaves no such trail.

## Build

```bash
sudo wwctl image build rockylinux-9
# Created image for Image rockylinux-9: /var/lib/warewulf/provision/images/rockylinux-9.img
# Compressed image for Image rockylinux-9: /var/lib/warewulf/provision/images/rockylinux-9.img.gz
```

Run this after any change made outside `wwctl` (for example if you edited files
directly in the chroot). `wwctl image list --long` shows the build time.

## Users: syncuser

If your users exist only in `/etc/passwd` on the server (no LDAP/AD), the UIDs
inside the image will not match the server's. That breaks things like `munge`
(lesson 12), which requires the same UID everywhere.

```bash
sudo wwctl image syncuser rockylinux-9          # push server UIDs/GIDs into the image
sudo wwctl image build --syncuser rockylinux-9  # or do it at build time
```

The other half of the feature is the `syncuser` **overlay**, which merges the
server's users into the node's `/etc/passwd` at boot. Include it in the node's
system overlays if you rely on local accounts.

## Lab

1. Import `rockylinux-9` and build it.
2. `wwctl image list --long` — note the kernel version and size.
3. `wwctl image kernels` — note the default kernel path.
4. Shell in and install two packages you always want (`tmux`, `vim-enhanced`).
   Exit and confirm the image rebuilt.
5. `wwctl image exec rockylinux-9 -- cat /etc/os-release` — prove the change
   persisted.
6. Look at the chroot from the host: `sudo ls /var/lib/warewulf/chroots/rockylinux-9/rootfs/etc`.
7. Do the Containerfile lab above: build `rockylinux-9-custom` from the base
   image, import it, and verify `htop` is installed. Then rebuild with
   `vim-enhanced` added (step 8) and re-verify.

## Check yourself

<details><summary>You ran <code>wwctl image import</code> without <code>--build</code>. What happens when a node tries to boot?</summary>

It fails: `warewulfd` has no built image archive to serve. Run
`wwctl image build <name>`.
</details>

<details><summary>Why not put <code>/etc/hosts</code> and <code>slurm.conf</code> in the image?</summary>

Because they differ per node (or change often). Putting them in the image means
rebuilding and re-shipping a gigabyte image for a one-line change, and every
node gets the same file. Overlays are rendered per node and rebuilt in seconds.
</details>

<details><summary>How do you know which kernel a node will boot?</summary>

`wwctl image kernels` lists kernels per image and marks the default;
`wwctl node list --all <node>` shows the effective `Kernel.Version`/`Kernel.Override`
after node and profile settings are merged.
</details>

<details><summary>Why is a Containerfile better than <code>wwctl image shell</code> for a production image?</summary>

The Containerfile is the recipe: it can be reviewed, versioned, rebuilt after a
base image update, and handed over. Edits made in a shell exist only inside the
chroot — nobody can tell what was changed or reproduce the image.
</details>

## Going deeper

- OS images: <https://warewulf.org/docs/v4.6.x/images/images.html>
- Image kernels: <https://warewulf.org/docs/v4.6.x/images/kernel.html>
- Syncuser: <https://warewulf.org/docs/v4.6.x/images/syncuser.html>
