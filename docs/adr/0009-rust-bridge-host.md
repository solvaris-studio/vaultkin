# 0009: The native-messaging host is a small Rust program

**Status:** Accepted (2026-12-23). Amends the transport part of
[0007](0007-native-messaging-bridge.md).

## Context

0007 said the relay "runs the full Electron binary; a slimmer dedicated host
binary can replace it later without protocol changes". Packaged builds already
moved off the Electron binary (the RunAsNode fuse is off): the host became a
Node single executable application built by `scripts/build-bridge-host.mjs`.
That binary embeds a whole Node runtime to run about 40 lines of relay code.
On Windows it was 94 MB, the biggest single file in the installer after the
Electron runtime. On macOS the script also downloaded two official Node builds
to make a universal binary.

The relay's job is small and fixed: read the extension origin from its
arguments, find the per-user socket, send one hello frame, then copy bytes in
both directions. It never sees plaintext after pairing (0007, 0008).

## Decision

Packaged builds ship `native/bridge-host`, a Rust program with the same
behaviour as the Node relay (`runRelay`, `originFromArgv`, `bridgeSocketPath`
in `src/electron/bridge-transport.ts`):

- **Same contract.** Origin only from the arguments (Chrome origin first, then
  a Firefox add-on id as `moz-extension-id:<id>`), exit 2 without one; the same
  socket path (SHA-256 of `securevault|` + the OS user name, as Node's
  `os.userInfo()` reads it); the same `relay-hello` first frame; the same
  `app-not-running` message and exit codes. Frames are not inspected or size
  checked by the relay, as before: the app's decoder enforces the 1 MiB limit.
- **Dependencies.** Only the OS bindings: `windows-sys` on Windows, `libc` on
  Unix (both MIT OR Apache-2.0). SHA-256 for the socket name is a short local
  function, tested against the FIPS 180-4 vectors and against Node. `Cargo.lock`
  is committed, builds use `--locked`, and CI runs clippy with warnings as
  errors and `cargo-deny` (advisories, licences, sources).
- **Windows I/O.** The pipe is opened with `FILE_FLAG_OVERLAPPED`, so a read
  waiting for the app never holds up a write from the browser (each operation
  has its own `OVERLAPPED`), and with `SECURITY_SQOS_PRESENT |
  SECURITY_IDENTIFICATION`, so a process that took the pipe name first cannot
  act as the user. `unsafe` is limited to these Win32 calls and `getpwuid_r`,
  each with a `SAFETY` comment.
- **Builds.** Windows: static C runtime (no VC++ redistributable). Linux: static
  musl binary, so it runs on older distributions and from the AppImage's stable
  copy. macOS: x86_64 and arm64 builds merged with `lipo`, ad hoc signed.
- **Dev keeps the Node relay** (`bridge-host.js` run by Electron in Node mode),
  so `pnpm electron:dev` needs no Rust toolchain. One contract test
  (`tests/integration/bridge-host.contract.test.ts`) runs the same cases
  against both hosts; CI builds the Rust host on Linux, macOS and Windows for
  every pull request and requires it there.

## Consequences

- The Windows host shrinks from 94,045,184 to 255,488 bytes; the Windows
  installer from 146.9 MB to 122.6 MB (same commit, only the host differs). A
  connected relay uses about 2 MiB of private memory instead of about 21 MiB.
- Release builds need a Rust toolchain (rustup) next to Node. The build script
  adds missing targets itself.
- End of stdin: on Unix the socket is half-closed and replies still reach the
  browser, as before. Windows pipes can't be half-closed; the relay waits until
  the app has read everything, then exits, which is what the Node relay's
  `socket.end()` already did there.
- Two implementations of one small contract must stay in step. The contract
  test is the guard; a protocol change means changing both and the test.
