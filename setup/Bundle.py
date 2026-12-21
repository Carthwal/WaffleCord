"""Add verified portable Node and pnpm to a Git archive for the Windows launcher."""

import hashlib
import io
import shutil
import sys
import tarfile
import urllib.request
import zipfile
from base64 import b64decode
from pathlib import Path

NODE = "node-v26.15.1-win-x64.zip"
NODE_HASH = "d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e"
PNPM = "pnpm-win32-x64-12.21.0.tgz"
PNPM_HASH = b64decode(
    "9TpkJemVApxJ1Z1w0ZFGN+AuSx4nJOqXSJUqMqDvaXTYwGOzvBiiWdFP9GN0ketiWCQS1Q0/pza2E7I3pP0OBQ=="
).hex()


def verified_file(cache, name, url, algorithm, digest, max_bytes):
    path = cache / name
    if path.is_file():
        data = path.read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(max_bytes + 1)
    if len(data) > max_bytes or hashlib.new(algorithm, data).hexdigest() != digest:
        raise ValueError(f"Unexpected bytes for {name}")
    if not path.exists():
        path.write_bytes(data)
    return data


def main(source, target, cache):
    cache.mkdir(parents=True, exist_ok=True)
    node = verified_file(
        cache, NODE, f"https://nodejs.org/dist/v26.15.1/{NODE}",
        "sha256", NODE_HASH, 80 * 1024**2,
    )
    pnpm = verified_file(
        cache, PNPM, "https://registry.npmjs.org/@pnpm/exe.win32-x64/-/exe.win32-x64-12.21.0.tgz",
        "sha512", PNPM_HASH, 45 * 1024**2,
    )
    if target.exists():
        raise FileExistsError(target)
    shutil.copyfile(source, target)
    with zipfile.ZipFile(target, "a", compression=zipfile.ZIP_DEFLATED) as zip_file:
        zip_file.writestr(f"setup/tools/{NODE}", node, compress_type=zipfile.ZIP_STORED)
        with tarfile.open(fileobj=io.BytesIO(pnpm), mode="r:gz") as archive:
            for member in archive:
                if member.isdir():
                    continue
                parts = member.name.split("/")
                if not member.isfile() or parts[0] != "package" or any(
                    part in ("", ".", "..") or "\\" in part or ":" in part for part in parts
                ):
                    raise ValueError(f"Unexpected pnpm entry {member.name}")
                with archive.extractfile(member) as entry:
                    zip_file.writestr("setup/tools/pnpm/" + "/".join(parts[1:]), entry.read())
    with zipfile.ZipFile(target) as zip_file:
        if zip_file.testzip() or "setup/tools/pnpm/pnpm.exe" not in zip_file.namelist():
            raise ValueError("Invalid portable release payload")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: py -3 setup/Bundle.py SOURCE_ZIP PORTABLE_ZIP CACHE_DIR")
    main(*map(Path, sys.argv[1:]))
