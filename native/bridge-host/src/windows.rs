//! Windows: a named pipe client opened for overlapped I/O.
//!
//! The relay reads from the app and writes to it at the same time, from two
//! threads. On a handle opened without FILE_FLAG_OVERLAPPED, Windows runs
//! operations on it one at a time, so a read waiting for the app would hold up
//! a write from the browser. With FILE_FLAG_OVERLAPPED each operation has its
//! own OVERLAPPED and event, and a read and a write can be in flight together.
//!
//! The pipe is opened with SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION:
//! if another process created a pipe with this name first, it can learn who
//! connected but cannot act as this user.

use std::io;
use std::ptr::null;
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, ERROR_BROKEN_PIPE, ERROR_IO_PENDING, ERROR_NO_DATA, ERROR_PIPE_BUSY,
    ERROR_PIPE_NOT_CONNECTED, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, FlushFileBuffers, ReadFile, WriteFile, FILE_FLAG_OVERLAPPED, OPEN_EXISTING,
    SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
};
use windows_sys::Win32::System::Pipes::WaitNamedPipeW;
use windows_sys::Win32::System::Threading::CreateEventW;
use windows_sys::Win32::System::WindowsProgramming::GetUserNameW;
use windows_sys::Win32::System::IO::{GetOverlappedResult, OVERLAPPED};

/// How long to wait while every instance of the app's pipe is busy (libuv,
/// and so the Node relay, waits up to 30 s too).
const BUSY_WAIT: Duration = Duration::from_secs(30);

pub struct Pipe(HANDLE);

// SAFETY: a pipe HANDLE may be used from any thread. Each operation below uses
// its own OVERLAPPED and event, so concurrent reads and writes don't share
// state; the handle is closed only in Drop, after both threads are done with it
// (the process exits instead of dropping while the other thread runs).
unsafe impl Send for Pipe {}
unsafe impl Sync for Pipe {}

impl Drop for Pipe {
    fn drop(&mut self) {
        // SAFETY: the handle came from CreateFileW and is closed only here.
        unsafe { CloseHandle(self.0) };
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn connect(path: &str) -> io::Result<Pipe> {
    let name = wide(path);
    let start = Instant::now();
    loop {
        // SAFETY: `name` is a NUL-terminated UTF-16 string that outlives the
        // call; all other pointer arguments are null where allowed.
        let h = unsafe {
            CreateFileW(
                name.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                0,
                null(),
                OPEN_EXISTING,
                FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION,
                std::ptr::null_mut(),
            )
        };
        if h != INVALID_HANDLE_VALUE {
            return Ok(Pipe(h));
        }
        // SAFETY: no other call between CreateFileW and here.
        let err = unsafe { GetLastError() };
        let left = BUSY_WAIT.saturating_sub(start.elapsed());
        if err != ERROR_PIPE_BUSY || left.is_zero() {
            return Err(io::Error::from_raw_os_error(err as i32));
        }
        // SAFETY: as above; the timeout is in milliseconds.
        unsafe { WaitNamedPipeW(name.as_ptr(), left.as_millis().min(u32::MAX as u128) as u32) };
    }
}

/// An event owned for the length of one overlapped operation.
struct Event(HANDLE);

impl Event {
    fn new() -> io::Result<Self> {
        // SAFETY: manual-reset, initially unsignalled, unnamed event.
        let h = unsafe { CreateEventW(null(), 1, 0, null()) };
        if h.is_null() {
            Err(io::Error::last_os_error())
        } else {
            Ok(Event(h))
        }
    }
}

impl Drop for Event {
    fn drop(&mut self) {
        // SAFETY: the handle came from CreateEventW and is closed only here.
        unsafe { CloseHandle(self.0) };
    }
}

enum Op<'a> {
    Read(&'a mut [u8]),
    Write(&'a [u8]),
}

impl Pipe {
    /// Starts one overlapped read or write and waits for it to finish.
    fn run(&self, op: Op<'_>) -> io::Result<usize> {
        let event = Event::new()?;
        // SAFETY: an all-zero OVERLAPPED is valid (offset 0, no event).
        let mut ov: OVERLAPPED = unsafe { std::mem::zeroed() };
        ov.hEvent = event.0;
        // Pipes take at most u32::MAX bytes per call; callers loop.
        let ok = match op {
            // SAFETY: `buf` and `ov` stay alive and unmoved until
            // GetOverlappedResult below has returned, which waits for the
            // operation to complete.
            Op::Read(buf) => unsafe {
                let len = buf.len().min(u32::MAX as usize) as u32;
                ReadFile(self.0, buf.as_mut_ptr(), len, std::ptr::null_mut(), &mut ov)
            },
            // SAFETY: as for the read.
            Op::Write(buf) => unsafe {
                let len = buf.len().min(u32::MAX as usize) as u32;
                WriteFile(self.0, buf.as_ptr(), len, std::ptr::null_mut(), &mut ov)
            },
        };
        if ok == 0 {
            // SAFETY: called right after the failed ReadFile/WriteFile.
            let err = unsafe { GetLastError() };
            if err != ERROR_IO_PENDING {
                return Err(io::Error::from_raw_os_error(err as i32));
            }
        }
        let mut done = 0u32;
        // SAFETY: `ov` belongs to the operation started above; bWait = TRUE
        // blocks until it completes, after which the buffer is free again.
        let ok = unsafe { GetOverlappedResult(self.0, &ov, &mut done, 1) };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(done as usize)
    }
}

fn is_closed_code(code: Option<i32>) -> bool {
    matches!(
        code.map(|c| c as u32),
        Some(ERROR_BROKEN_PIPE) | Some(ERROR_PIPE_NOT_CONNECTED) | Some(ERROR_NO_DATA)
    )
}

pub fn is_closed(e: &io::Error) -> bool {
    is_closed_code(e.raw_os_error())
}

impl crate::Conn for Pipe {
    fn read(&self, buf: &mut [u8]) -> io::Result<usize> {
        loop {
            match self.run(Op::Read(buf)) {
                // A zero-byte read on a byte-mode pipe is not the end of it.
                Ok(0) => continue,
                Ok(n) => return Ok(n),
                Err(e) if is_closed(&e) => return Ok(0),
                Err(e) => return Err(e),
            }
        }
    }
    fn write_all(&self, mut buf: &[u8]) -> io::Result<()> {
        while !buf.is_empty() {
            let n = self.run(Op::Write(buf))?;
            if n == 0 {
                return Err(io::Error::from(io::ErrorKind::WriteZero));
            }
            buf = &buf[n..];
        }
        Ok(())
    }
    fn finish_writing(&self) -> bool {
        // Named pipes can't be half-closed. Node's socket.end() on a pipe
        // (libuv's pipe shutdown) waits until the app has read what was sent,
        // then closes the connection; main() exits after this returns, which
        // does the same. The browser has closed stdin, so it reads no more.
        // SAFETY: valid handle; FlushFileBuffers only waits for the reader.
        unsafe { FlushFileBuffers(self.0) };
        false
    }
}

/// The user name as libuv's `uv_os_get_passwd` (and so Node's
/// `os.userInfo().username`) reads it on Windows: GetUserNameW.
pub fn username() -> String {
    // UNLEN (256) + 1, with room to spare.
    let mut buf = [0u16; 512];
    let mut len = buf.len() as u32;
    // SAFETY: `buf` and `len` describe a writable buffer of `len` characters.
    let ok = unsafe { GetUserNameW(buf.as_mut_ptr(), &mut len) };
    if ok == 0 || len == 0 {
        return String::new();
    }
    // `len` includes the terminating NUL.
    let chars = &buf[..(len as usize - 1).min(buf.len())];
    String::from_utf16_lossy(chars)
}
