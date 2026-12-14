#!/usr/bin/env python3
"""Reject a generated types file that is not canonical UTF-8/LF text.

Guards the cheap-but-silent failure mode where a Windows shell redirect or an
old generator wrote a BOM, UTF-16, CRLF, or a replacement character (U+FFFD)
into src/types/database.ts while the exported TypeScript still looked fine.
"""
import sys


def main(path: str) -> int:
    with open(path, "rb") as fh:
        data = fh.read()

    problems = []
    if data.startswith(b"\xef\xbb\xbf"):
        problems.append("UTF-8 BOM")
    if b"\xff\xfe" == data[:2] or b"\xfe\xff" == data[:2]:
        problems.append("UTF-16 BOM")
    if b"\xef\xbf\xbd" in data:
        problems.append("U+FFFD replacement character")
    if b"\r" in data:
        problems.append("CR byte (CRLF line ending)")
    if not data.endswith(b"\n"):
        problems.append("missing trailing newline")
    try:
        data.decode("utf-8")
    except UnicodeDecodeError as exc:
        problems.append(f"invalid UTF-8 at byte {exc.start}")

    if problems:
        print("generated types guard: FAIL: " + "; ".join(problems), file=sys.stderr)
        return 1

    non_ascii = sum(1 for byte in data if byte > 0x7F)
    print(f"generated types guard: OK ({len(data)} bytes, LF, UTF-8, non-ASCII={non_ascii})")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: check-generated-types.py <path>", file=sys.stderr)
        raise SystemExit(2)
    raise SystemExit(main(sys.argv[1]))
