//! Native-messaging framing: a 4-byte little-endian length, then UTF-8 JSON.

pub fn encode(json: &[u8]) -> Vec<u8> {
    // Only small frames written by this program go through here.
    let len = u32::try_from(json.len()).unwrap_or(u32::MAX);
    let mut out = Vec::with_capacity(4 + json.len());
    out.extend_from_slice(&len.to_le_bytes());
    out.extend_from_slice(json);
    out
}

/// `{"t":"relay-hello","origin":<origin>}`, as `JSON.stringify` writes it.
pub fn relay_hello(origin: &str) -> Vec<u8> {
    let mut json = String::from(r#"{"t":"relay-hello","origin":"#);
    push_json_string(&mut json, origin);
    json.push('}');
    encode(json.as_bytes())
}

fn push_json_string(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hello_frame() {
        let f = relay_hello("chrome-extension://abcdefghijklmnopabcdefghijklmnop/");
        let body = br#"{"t":"relay-hello","origin":"chrome-extension://abcdefghijklmnopabcdefghijklmnop/"}"#;
        assert_eq!(&f[..4], &(body.len() as u32).to_le_bytes());
        assert_eq!(&f[4..], body);
    }

    #[test]
    fn escapes_like_json_stringify() {
        let f = relay_hello("a\"b\\c\u{1}");
        assert_eq!(&f[4..], br#"{"t":"relay-hello","origin":"a\"b\\c\u0001"}"#);
    }
}
