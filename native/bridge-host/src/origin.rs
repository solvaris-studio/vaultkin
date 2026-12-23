//! The calling extension, as the browser reports it in the arguments.
//! Same rules as `originFromArgv` in `src/electron/bridge-transport.ts`.

/// Chrome/Edge: `chrome-extension://<32 letters a-p>/`, searched first.
/// Firefox: the add-on id (`name@domain` or `{GUID}`), as `moz-extension-id:<id>`.
pub fn from_args(args: &[String]) -> Option<String> {
    if let Some(a) = args.iter().find(|a| is_chrome_origin(a)) {
        return Some(a.clone());
    }
    args.iter()
        .find(|a| is_firefox_email_id(a) || is_firefox_guid_id(a))
        .map(|id| format!("moz-extension-id:{id}"))
}

/// `/^chrome-extension:\/\/[a-p]{32}\/$/`
fn is_chrome_origin(a: &str) -> bool {
    a.strip_prefix("chrome-extension://")
        .and_then(|rest| rest.strip_suffix('/'))
        .is_some_and(|id| id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b)))
}

/// `[\w.-]` without the `u` flag: ASCII letters, digits, `_`, `.` and `-`.
fn is_word_dot_dash(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'.' || b == b'-'
}

/// `/^[\w.-]+@[\w.-]+$/`
fn is_firefox_email_id(a: &str) -> bool {
    match a.split_once('@') {
        Some((user, domain)) => {
            !user.is_empty()
                && !domain.is_empty()
                && user.bytes().all(is_word_dot_dash)
                && domain.bytes().all(is_word_dot_dash)
        }
        None => false,
    }
}

/// `/^\{[0-9a-f-]{36}\}$/i`
fn is_firefox_guid_id(a: &str) -> bool {
    a.strip_prefix('{')
        .and_then(|rest| rest.strip_suffix('}'))
        .is_some_and(|g| g.len() == 36 && g.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }
    const CHROME: &str = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";

    #[test]
    fn chrome_origin_even_after_other_args() {
        let a = args(&["--parent-window=0", CHROME]);
        assert_eq!(from_args(&a).as_deref(), Some(CHROME));
    }

    #[test]
    fn chrome_wins_over_firefox_id() {
        let a = args(&["vaultkin@solvaris", CHROME]);
        assert_eq!(from_args(&a).as_deref(), Some(CHROME));
    }

    #[test]
    fn rejects_bad_chrome_origins() {
        for bad in [
            "chrome-extension://abcdefghijklmnopabcdefghijklmnoq/",
            "chrome-extension://abcdefghijklmnopabcdefghijklmno/",
            "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
            "chrome-extension://ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP/",
        ] {
            assert_eq!(from_args(&args(&[bad])), None, "{bad}");
        }
    }

    #[test]
    fn firefox_ids() {
        let a = args(&[
            "/home/u/.mozilla/native-messaging-hosts/x.json",
            "vaultkin@solvaris.studio",
        ]);
        assert_eq!(
            from_args(&a).as_deref(),
            Some("moz-extension-id:vaultkin@solvaris.studio")
        );
        let g = "{0123ABCD-4567-89ab-cdef-0123456789AB}";
        assert_eq!(
            from_args(&args(&[g])),
            Some(format!("moz-extension-id:{g}"))
        );
    }

    #[test]
    fn rejects_bad_firefox_ids() {
        for bad in [
            "a@b@c",
            "@b",
            "a@",
            "a b@c",
            "{0123}",
            "{0123abcd-4567-89ab-cdef-0123456789ag}",
            "ä@b",
        ] {
            assert_eq!(from_args(&args(&[bad])), None, "{bad}");
        }
    }

    #[test]
    fn nothing() {
        assert_eq!(from_args(&[]), None);
    }
}
