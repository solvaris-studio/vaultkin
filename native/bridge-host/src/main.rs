//! Vaultkin native-messaging host (ADR 0007, amended by ADR 0009).
//!
//! The browser starts this program with the calling extension's origin as an
//! argument. It connects to the running desktop app's per-user socket, sends
//! one relay-authored hello frame carrying that origin, and then copies bytes
//! unchanged in both directions. It never parses or keeps the frames that
//! follow: after pairing they are sealed end to end between the extension and
//! the app's renderer.
//!
//! Behaviour matches the Node relay in `src/electron/bridge-transport.ts`
//! (`runRelay`, `originFromArgv`, `bridgeSocketPath`), which dev builds still
//! use; `tests/integration/bridge-host.contract.test.ts` runs the same cases
//! against both.
//!
//! End of stdin: on Unix the socket is half-closed and replies still reach
//! the browser until the app closes it; Windows pipes can't be half-closed,
//! so the relay waits until the app has read everything, then exits (as the
//! Node relay does).
//!
//! Exit codes: 0 app not running (after telling the browser), the app
//! closed the connection, or stdin ended (Windows); 1 I/O error after connecting; 2 no extension origin
//! in the arguments.

mod frame;
mod origin;
mod sha256;
mod socket_path;

#[cfg(unix)]
mod unix;
#[cfg(unix)]
use unix as platform;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
use windows as platform;

use std::io::{self, Read, Write};
use std::process::exit;
use std::thread;

const CHUNK: usize = 64 * 1024;

/// The connection to the app, as each platform provides it.
pub trait Conn: Send + Sync + 'static {
    /// Reads some bytes; `Ok(0)` means the app closed the connection.
    fn read(&self, buf: &mut [u8]) -> io::Result<usize>;
    fn write_all(&self, buf: &[u8]) -> io::Result<()>;
    /// The browser closed stdin: stop sending, keep receiving.
    /// The browser closed stdin: stop sending. Returns true if the relay
    /// should keep receiving (a half-close), false if it is done.
    fn finish_writing(&self) -> bool;
}

fn to_browser(bytes: &[u8]) -> io::Result<()> {
    let mut out = io::stdout().lock();
    out.write_all(bytes)?;
    out.flush()
}

fn main() {
    let args: Vec<String> = std::env::args_os()
        .skip(1)
        .filter_map(|a| a.into_string().ok())
        .collect();
    let Some(origin) = origin::from_args(&args) else {
        let _ = io::stderr().write_all(b"vaultkin-bridge-host: missing extension origin\n");
        exit(2);
    };

    let path = socket_path::bridge_socket_path();
    let conn = match platform::connect(&path) {
        Ok(c) => std::sync::Arc::new(c),
        Err(_) => {
            // Same as the Node relay: tell the extension, then exit cleanly.
            let _ = to_browser(&frame::encode(br#"{"t":"error","code":"app-not-running"}"#));
            exit(0);
        }
    };

    if conn.write_all(&frame::relay_hello(&origin)).is_err() {
        exit(1);
    }

    // Browser → app. Frames are already length-prefixed by the browser.
    let up = std::sync::Arc::clone(&conn);
    thread::spawn(move || {
        let mut stdin = io::stdin().lock();
        let mut buf = vec![0u8; CHUNK];
        loop {
            match stdin.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if let Err(e) = up.write_all(&buf[..n]) {
                        // A closed connection is reported by the reader
                        // (exit 0); anything else is an error after connecting.
                        if platform::is_closed(&e) {
                            return;
                        }
                        exit(1);
                    }
                }
            }
        }
        if !up.finish_writing() {
            exit(0);
        }
    });

    // App → browser, on the main thread.
    let mut buf = vec![0u8; CHUNK];
    loop {
        match conn.read(&mut buf) {
            Ok(0) => exit(0),
            Ok(n) => {
                if to_browser(&buf[..n]).is_err() {
                    exit(1);
                }
            }
            Err(e) if platform::is_closed(&e) => exit(0),
            Err(_) => exit(1),
        }
    }
}
