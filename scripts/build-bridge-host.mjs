/**
 * Build the browser-extension native-messaging host (native/bridge-host, a
 * small Rust program; ADR 0009). Output: build/bridge-host/vaultkin-bridge-host[.exe]
 *
 * - Windows: x86_64-pc-windows-msvc, C runtime linked statically.
 * - Linux: x86_64-unknown-linux-musl, a static binary that also runs on
 *   distributions older than the build machine.
 * - macOS: x86_64 and aarch64 builds merged with `lipo` into one universal
 *   binary, ad hoc signed (a release signing step would re-sign it).
 *
 * Needs a Rust toolchain (rustup); missing targets are added with
 * `rustup target add`. Builds with --locked, so Cargo.lock decides every
 * dependency version. CARGO_TARGET_DIR is honoured.
 * SV_BRIDGE_HOST_TARGET overrides the target triple (one target, no lipo).
 */
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

const NAME = "vaultkin-bridge-host";
const crate = path.resolve("native/bridge-host");
const out = path.resolve("build/bridge-host");
const targetDir = process.env.CARGO_TARGET_DIR
  ? path.resolve(process.env.CARGO_TARGET_DIR)
  : path.join(crate, "target");

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });

const defaults = {
  win32: ["x86_64-pc-windows-msvc"],
  linux: ["x86_64-unknown-linux-musl"],
  darwin: ["x86_64-apple-darwin", "aarch64-apple-darwin"],
};
const targets = process.env.SV_BRIDGE_HOST_TARGET
  ? [process.env.SV_BRIDGE_HOST_TARGET]
  : defaults[process.platform];
if (!targets) throw new Error(`no bridge host target for ${process.platform}`);

const installed = (() => {
  try {
    return execFileSync("rustup", ["target", "list", "--installed"], { encoding: "utf8" });
  } catch {
    return null; // no rustup: use the toolchain as it is
  }
})();

const binaries = targets.map((target) => {
  if (installed !== null && !installed.split(/\r?\n/).includes(target)) {
    run("rustup", ["target", "add", target]);
  }
  run("cargo", ["build", "--release", "--locked", "--target", target], {
    cwd: crate,
    env: { ...process.env, CARGO_TARGET_DIR: targetDir },
  });
  const exe = target.includes("windows") ? `${NAME}.exe` : NAME;
  return path.join(targetDir, target, "release", exe);
});

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const result = path.join(out, path.basename(binaries[0]));

if (binaries.length > 1) {
  run("lipo", ["-create", ...binaries, "-output", result]);
  run("codesign", ["--sign", "-", "--force", result]);
} else {
  fs.copyFileSync(binaries[0], result);
}
fs.chmodSync(result, 0o755);
console.log(`built ${result} (${fs.statSync(result).size} bytes)`);
