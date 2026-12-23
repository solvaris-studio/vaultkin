//! macOS and Linux: a Unix domain socket (the app creates it with mode 0600).

use std::ffi::CStr;
use std::io::{self, Read, Write};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;

pub struct Socket {
    reader: UnixStream,
    writer: UnixStream,
}

pub fn connect(path: &str) -> io::Result<Socket> {
    let reader = UnixStream::connect(path)?;
    let writer = reader.try_clone()?;
    Ok(Socket { reader, writer })
}

impl crate::Conn for Socket {
    fn read(&self, buf: &mut [u8]) -> io::Result<usize> {
        (&self.reader).read(buf)
    }
    fn write_all(&self, buf: &[u8]) -> io::Result<()> {
        (&self.writer).write_all(buf)
    }
    fn finish_writing(&self) -> bool {
        // Half-close, like Node's socket.end(): the app sees end of input and
        // whatever it still sends back is delivered.
        let _ = self.writer.shutdown(Shutdown::Write);
        true
    }
}

pub fn is_closed(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::BrokenPipe
}

/// The effective user's login name, as libuv's `uv_os_get_passwd` (and so
/// Node's `os.userInfo().username`) reads it: getpwuid_r(geteuid()).
pub fn username() -> String {
    let mut buf = vec![0 as libc::c_char; 16 * 1024];
    // SAFETY: zeroed `passwd` is a valid out-parameter; `buf` outlives the
    // call and its length is passed; `result` is only read after success.
    unsafe {
        let mut pw: libc::passwd = std::mem::zeroed();
        let mut result: *mut libc::passwd = std::ptr::null_mut();
        let rc = libc::getpwuid_r(
            libc::geteuid(),
            &mut pw,
            buf.as_mut_ptr(),
            buf.len(),
            &mut result,
        );
        if rc != 0 || result.is_null() || pw.pw_name.is_null() {
            return String::new();
        }
        CStr::from_ptr(pw.pw_name).to_string_lossy().into_owned()
    }
}
