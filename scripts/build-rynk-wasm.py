#!/usr/bin/env python3
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

# Keep REV in step with the rmk pins in qemu/Cargo.toml and src-tauri/Cargo.toml —
# firmware and wasm client must come from one protocol commit.
URL, REV = "https://github.com/rmk-rs/rmk.git", "91ff3cc75294289bcb89a16a27f2885fe0419211"
ROOT = Path(__file__).resolve().parent.parent
WASM_OUT = ROOT / "src" / "rynk" / "wasm"

def has_rynk(repo):
    return (repo / "rynk" / "rynk-wasm" / "Cargo.toml").is_file()

# Prefer a local checkout so edits to rynk land here without a push; CI has neither and clones.
def resolve_repo():
    env = os.environ.get("RMK_REPO")
    if env:
        repo = Path(env).expanduser().resolve()
        if not has_rynk(repo):
            sys.exit(f"RMK_REPO={repo} has no rynk/rynk-wasm/Cargo.toml")
        return repo, False
    sibling = ROOT.parent / "rmk"
    if has_rynk(sibling):
        return sibling, False
    work = Path(tempfile.mkdtemp(prefix="rmk-wasm-"))
    # fetch, not clone: `clone --branch` takes a ref, never a sha.
    subprocess.run(["git", "init", "-q", str(work)], check=True)
    subprocess.run(["git", "-C", str(work), "fetch", "-q", "--depth", "1", URL, REV], check=True)
    subprocess.run(["git", "-C", str(work), "checkout", "-q", "FETCH_HEAD"], check=True)
    return work, True

repo, temporary = resolve_repo()
print(f"building rynk-wasm from {repo}")
subprocess.run(["wasm-pack", "build", "--target", "web", "--release", str(repo / "rynk" / "rynk-wasm")], check=True)
shutil.rmtree(WASM_OUT, ignore_errors=True)
shutil.copytree(repo / "rynk" / "rynk-wasm" / "pkg", WASM_OUT)
node_bin = shutil.which("node")
if node_bin:
    subprocess.run([
        node_bin, "-e",
        (
            "import('./src/rynk/wasm/rynk_wasm.js').then(async m => {"
            " const fs = await import('node:fs');"
            " await m.default({ module_or_path: fs.readFileSync('./src/rynk/wasm/rynk_wasm_bg.wasm') });"
            " const hid = m.all_hid_keycodes();"
            " const vals = [...m.hid_keycode_values()];"
            " const out = ["
            "  '// Generated from rynk-wasm (rmk-types) for zero-WASM demo startup.',"
            "  \"import type { HidKeyCode } from '../rynk'\","
            "  '',"
            "  `export const STATIC_HID_CODES = '${hid.join(' ')}'.split(' ') as readonly HidKeyCode[]`,"
            "  `export const STATIC_HID_VALUES = new Uint8Array([${vals.join(', ')}])`,"
            "  '',"
            " ].join('\\n');"
            " fs.writeFileSync('src/lib/static-hid.ts', out);"
            "})"
        ),
    ], cwd=str(ROOT), check=True)
if temporary:
    shutil.rmtree(repo, ignore_errors=True)
