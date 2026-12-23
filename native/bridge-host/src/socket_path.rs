//! Where the running app listens. Same rules as `bridgeSocketPath` in
//! `src/electron/bridge-transport.ts`:
//!
//! - `SV_BRIDGE_SOCKET` if set and not empty (isolated test instances);
//! - otherwise a per-OS-user name: `<tag>` is the first 16 hex characters of
//!   sha256("securevault|" + username), where username is what Node's
//!   `os.userInfo().username` returns (an OS call, not an environment
//!   variable);
//! - Windows: `\\.\pipe\securevault-bridge-<tag>`;
//! - elsewhere: `<XDG_RUNTIME_DIR or os.tmpdir()>/securevault-bridge-<tag>.sock`.

use crate::sha256;

pub fn bridge_socket_path() -> String {
    if let Some(p) = non_empty_env("SV_BRIDGE_SOCKET") {
        return p;
    }
    let tag = user_tag(&crate::platform::username());
    platform_path(&tag)
}

pub fn user_tag(username: &str) -> String {
    let digest = sha256::digest(format!("securevault|{username}").as_bytes());
    sha256::hex(&digest)[..16].to_string()
}

fn non_empty_env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

#[cfg(windows)]
fn platform_path(tag: &str) -> String {
    format!(r"\\.\pipe\securevault-bridge-{tag}")
}

#[cfg(unix)]
fn platform_path(tag: &str) -> String {
    let dir = non_empty_env("XDG_RUNTIME_DIR").unwrap_or_else(node_tmpdir);
    posix_join(&dir, &format!("securevault-bridge-{tag}.sock"))
}

/// Node's `os.tmpdir()` on POSIX: TMPDIR, TMP, TEMP, else /tmp, without a
/// trailing slash.
#[cfg(unix)]
fn node_tmpdir() -> String {
    let mut dir = non_empty_env("TMPDIR")
        .or_else(|| non_empty_env("TMP"))
        .or_else(|| non_empty_env("TEMP"))
        .unwrap_or_else(|| "/tmp".to_string());
    if dir.len() > 1 && dir.ends_with('/') {
        dir.pop();
    }
    dir
}

/// Node's `path.posix.join(dir, name)`: joins, then normalizes `//`, `.` and `..`.
#[cfg_attr(not(unix), allow(dead_code))]
fn posix_join(dir: &str, name: &str) -> String {
    let joined = format!("{dir}/{name}");
    let absolute = joined.starts_with('/');
    let mut parts: Vec<&str> = Vec::new();
    for seg in joined.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                if parts.last().is_some_and(|p| *p != "..") {
                    parts.pop();
                } else if !absolute {
                    parts.push("..");
                }
            }
            s => parts.push(s),
        }
    }
    let body = parts.join("/");
    if absolute {
        format!("/{body}")
    } else if body.is_empty() {
        ".".to_string()
    } else {
        body
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Expected values computed with Node:
    // crypto.createHash("sha256").update("securevault|" + u).digest("hex").slice(0, 16)
    #[test]
    fn tags_match_node() {
        assert_eq!(user_tag("alice"), "dba49bcca940e2dc");
        assert_eq!(user_tag("Zoë Ñúñez"), "d5f2731f7449f7fa");
        assert_eq!(user_tag("ユーザー"), "0f71ded1dcf53717");
        assert_eq!(user_tag("user name"), "85e7790fac81f69e");
    }

    #[test]
    fn join_like_node() {
        assert_eq!(
            posix_join("/run/user/1000", "x.sock"),
            "/run/user/1000/x.sock"
        );
        assert_eq!(posix_join("/tmp/", "x.sock"), "/tmp/x.sock");
        assert_eq!(
            posix_join("/var//folders/./a/../T", "x.sock"),
            "/var/folders/T/x.sock"
        );
        assert_eq!(posix_join("rel", "x.sock"), "rel/x.sock");
    }
}
