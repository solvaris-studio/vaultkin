// @vitest-environment node
/**
 * Contract for the native-messaging host (ADR 0007, 0009): the same cases run
 * against the Node relay that dev builds use (src/electron/bridge-host.ts) and
 * the Rust host that packaged builds ship (native/bridge-host).
 *
 * The Rust cases run when the binary exists: SV_RUST_BRIDGE_HOST, or
 * build/bridge-host/ after `pnpm build:bridge-host`. With
 * SV_REQUIRE_RUST_BRIDGE_HOST=1 (CI's Rust job) a missing binary fails.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "child_process";
import { build } from "esbuild";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { bridgeSocketPath } from "../../src/electron/bridge-transport";

const root = path.resolve(__dirname, "..", "..");
const CHROME = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";
const FIREFOX = "vaultkin@solvaris.studio";
const exeName = `vaultkin-bridge-host${process.platform === "win32" ? ".exe" : ""}`;
const rustHost =
  process.env.SV_RUST_BRIDGE_HOST || path.join(root, "build", "bridge-host", exeName);
const haveRust = fs.existsSync(rustHost);
if (process.env.SV_REQUIRE_RUST_BRIDGE_HOST === "1" && !haveRust) {
  throw new Error(`Rust bridge host not found: ${rustHost}`);
}

let work = "";
let nodeHostJs = "";
let n = 0;

beforeAll(async () => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), "vk-host-"));
  nodeHostJs = path.join(work, "bridge-host.cjs");
  await build({
    entryPoints: [path.join(root, "src/electron/bridge-host.ts")],
    outfile: nodeHostJs,
    bundle: true,
    platform: "node",
    format: "cjs",
    logLevel: "silent",
  });
});
afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

const socketName = () =>
  process.platform === "win32"
    ? `\\\\.\\pipe\\vk-contract-${process.pid}-${++n}`
    : path.join(work, `s${++n}.sock`);

function frame(msg: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(msg));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

/** Splits a byte stream into frames. */
class Frames {
  private buf = Buffer.alloc(0);
  private waiters: Array<() => void> = [];
  readonly got: Buffer[] = [];
  push(chunk: Buffer) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 4) {
      const len = this.buf.readUInt32LE(0);
      if (this.buf.length < 4 + len) break;
      this.got.push(this.buf.subarray(0, 4 + len));
      this.buf = this.buf.subarray(4 + len);
    }
    this.waiters.splice(0).forEach((w) => w());
  }
  async next(i: number, timeout = 10_000): Promise<Buffer> {
    const until = Date.now() + timeout;
    while (this.got.length <= i) {
      if (Date.now() > until) throw new Error(`timeout waiting for frame ${i}`);
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(r, 50);
      });
    }
    return this.got[i];
  }
}
const json = (b: Buffer) => JSON.parse(b.subarray(4).toString("utf8"));

type Host = {
  frames: Frames;
  stderr: () => string;
  write: (b: Buffer) => void;
  end: () => void;
  exit: Promise<number | null>;
};

function start(kind: "node" | "rust", args: string[], socket: string | null): Host {
  const env = { ...process.env };
  delete env.SV_BRIDGE_SOCKET;
  if (socket) env.SV_BRIDGE_SOCKET = socket;
  const proc =
    kind === "node"
      ? spawn(process.execPath, [nodeHostJs, ...args], { env })
      : spawn(rustHost, args, { env });
  const frames = new Frames();
  let err = "";
  proc.stdout.on("data", (c: Buffer) => frames.push(c));
  proc.stderr.on("data", (c: Buffer) => (err += c.toString()));
  return {
    frames,
    stderr: () => err,
    write: (b) => proc.stdin.write(b),
    end: () => proc.stdin.end(),
    exit: new Promise((r) => proc.on("exit", (code) => r(code))),
  };
}

/** A stand-in for the app's side: one connection, its bytes and frames. */
function fakeApp(socket: string) {
  const frames = new Frames();
  let conn: net.Socket | null = null;
  let ended = false;
  const server = net.createServer({ allowHalfOpen: true });
  const connected = new Promise<net.Socket>((resolve) => {
    server.once("connection", (s) => {
      conn = s;
      s.on("data", (c: Buffer) => frames.push(c));
      s.on("end", () => (ended = true));
      s.on("error", () => {});
      resolve(s);
    });
  });
  /** Resolves false if the name is taken (for example by a running Vaultkin). */
  const listening = new Promise<boolean>((r) => {
    server.once("error", () => r(false));
    server.listen(socket, () => r(true));
  });
  return {
    frames,
    listening,
    connected,
    ended: () => ended,
    close: () => {
      (conn as net.Socket | null)?.destroy();
      server.close();
    },
  };
}

const kinds = [
  ["node", true],
  ["rust", haveRust],
] as const;

for (const [kind, enabled] of kinds) {
  describe.skipIf(!enabled)(`${kind} bridge host`, () => {
    it("exits 2 without an extension origin", async () => {
      const h = start(kind, ["--parent-window=0"], socketName());
      expect(await h.exit).toBe(2);
      expect(h.stderr()).toContain("missing extension origin");
    });

    it("tells the browser when the app isn't running, then exits 0", async () => {
      const h = start(kind, [CHROME], socketName());
      expect(json(await h.frames.next(0))).toEqual({ t: "error", code: "app-not-running" });
      expect(await h.exit).toBe(0);
    });

    it("sends the relay hello first, with the origin from the arguments", async () => {
      for (const [args, origin] of [
        [["--parent-window=0", CHROME], CHROME],
        [["/path/to/manifest.json", FIREFOX], `moz-extension-id:${FIREFOX}`],
      ] as const) {
        const sock = socketName();
        const app = fakeApp(sock);
        await app.listening;
        const h = start(kind, [...args], sock);
        const hello = await app.frames.next(0);
        expect(json(hello)).toEqual({ t: "relay-hello", origin });
        expect(hello.readUInt32LE(0)).toBe(hello.length - 4);
        app.close();
        expect(await h.exit).toBe(0);
      }
    });

    it("copies frames both ways unchanged, a write while a read is pending", async () => {
      const sock = socketName();
      const app = fakeApp(sock);
      await app.listening;
      const h = start(kind, [CHROME], sock);
      const conn = await app.connected;
      await app.frames.next(0);
      // The host is now waiting to read from the app; the browser writes.
      await new Promise((r) => setTimeout(r, 300));
      const small = frame({ t: "hello", pub: "x".repeat(100) });
      const big = frame({ t: "sealed", m: "ü".repeat(400_000) }); // ~800 KB
      h.write(small);
      // A frame split over several writes arrives whole.
      h.write(big.subarray(0, 3));
      await new Promise((r) => setTimeout(r, 50));
      h.write(big.subarray(3, 100_000));
      h.write(big.subarray(100_000));
      expect((await app.frames.next(1)).equals(small)).toBe(true);
      expect((await app.frames.next(2)).equals(big)).toBe(true);

      const back = frame({ t: "sealed", m: "ß".repeat(300_000) });
      conn.write(back);
      conn.write(small);
      expect((await h.frames.next(0)).equals(back)).toBe(true);
      expect((await h.frames.next(1)).equals(small)).toBe(true);

      app.close();
      expect(await h.exit).toBe(0);
    });

    it("after the browser closes stdin, passes on what was sent and half-closes", async () => {
      const sock = socketName();
      const app = fakeApp(sock);
      await app.listening;
      const h = start(kind, [CHROME], sock);
      const conn = await app.connected;
      await app.frames.next(0);
      const req = frame({ t: "sealed", m: "last" });
      h.write(req);
      h.end();
      expect((await app.frames.next(1)).equals(req)).toBe(true);
      if (process.platform === "win32") {
        // Pipes can't be half-closed: once the app has read everything, the
        // relay closes the connection and exits (Node's socket.end() too).
        expect(await h.exit).toBe(0);
        return app.close();
      }
      // Unix: the app sees end of input, and its reply still arrives.
      await new Promise((r) => setTimeout(r, 200));
      expect(app.ended()).toBe(true);
      const reply = frame({ t: "sealed", m: "reply" });
      conn.end(reply);
      expect((await h.frames.next(0)).equals(reply)).toBe(true);
      expect(await h.exit).toBe(0);
      app.close();
    });

    it("exits 0 when the app closes the connection", async () => {
      const sock = socketName();
      const app = fakeApp(sock);
      await app.listening;
      const h = start(kind, [CHROME], sock);
      await app.frames.next(0);
      app.close();
      expect(await h.exit).toBe(0);
    });

    it("finds the app at the per-user socket when SV_BRIDGE_SOCKET is unset", async () => {
      const sock = bridgeSocketPath();
      const app = fakeApp(sock);
      // A running Vaultkin already owns the name: nothing to compare against.
      if (!(await app.listening)) return app.close();
      const h = start(kind, [CHROME], null);
      expect(json(await app.frames.next(0))).toEqual({ t: "relay-hello", origin: CHROME });
      app.close();
      expect(await h.exit).toBe(0);
    });
  });
}
