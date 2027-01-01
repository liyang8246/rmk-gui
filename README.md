<div align="center">
<img src="./src-tauri/icons/icon.png" alt="RMK GUI" width="128" />
<h3>
Gui configuration for <a href="https://github.com/rmk-rs/rmk">RMK</a> based on <a href="https://github.com/tauri-apps/tauri">Tauri</a> and <a href="https://github.com/sveltejs/svelte">Svelte</a>
</h3>
</div>

## Warn

本项目当前正处于史诗级屎山构建阶段, 建议您保持安全距离观赏.

This project is currently in the process of building an epic-level shit mountain. It is recommended to observe from a
safe distance.

## Install

> RMK GUI now supports only firmware built from RMK's `main` branch.

Go to the release page to download the corresponding installation package. Supports Windows (x64/x86), Linux (x64/arm64)
and macOS 10.15+ (intel/apple).

## Firmware updates

Open **Firmware update** in the app or on the web and choose the publisher's signed `.rmkpack`. Keep both halves awake and follow the key prompts. RMK GUI checks the connected device, selects each inactive slot and verifies both halves after restart. Choosing the same package again resumes any unfinished roles. The app and each browser keep separate local caches. A missing cache triggers a full download.

This requires compatible signed-update firmware on every role, a secure context with Ed25519 support and access to the keyboard. On the web, grant access over a supported Bluetooth, USB or HID connection. Use the app if the browser does not offer your connection.

Keyboard makers can open **Publisher tools** to create or import a key, save an encrypted backup and sign a package locally. Keep the passphrase and backup separate. Build each role with the exported public key. For **First install**, verify the package with a separately trusted public key and use the board's provisioning method to install its initial images, state and compatible bootloader.

## Features

- Based on Rust and Tauri2 frameworks.
- Concise and modern user interface, built with Svelte 5 and Tailwind CSS 4.
- Connects to firmware speaking Rynk 0.4 over raw USB (WebUSB in the browser), BLE, and WebHID.
- Edits sticky (one-shot) key profiles, including the keys each profile ignores.
- Reaches a keyboard through an RMK BLE dongle, and binds the keys that pair the two.
- Support for Windows, macOS, and Linux.

## Development

Make sure you have Rust, NodeJS and Python installed on your system.

1. Clone the repository:
   ```bash
   git clone https://github.com/liyang8246/rmk-gui.git
   cd rmk-gui
   ```
2. Install dependencies:
   ```bash
   pnpm install
   rustup target add wasm32-unknown-unknown
   cargo install wasm-pack
   ```
3. Build the protocol client:
   ```bash
   pnpm build:wasm
   ```
   `src/rynk/wasm/` is a build artifact and is not checked in, so this step is
   required before anything else runs. It compiles `rynk-wasm` from the RMK
   revision pinned in the script. To develop against a compatible local
   checkout, set `RMK_REPO` to its path before building and testing.
4. Start the development server:
   ```bash
   pnpm dev:web     # browser only
   pnpm dev:tauri   # desktop app — runs dev:web itself, don't start both
   ```
5. Build the application:
   ```bash
   pnpm build:web
   pnpm build:tauri  # runs build:web itself
   ```

### Testing

```bash
pnpm test        # unit tests — no device and no wasm build needed
pnpm test:qemu   # end-to-end against the riscv fixture firmware
pnpm check       # svelte-check
CI=true pnpm lint
```

`pnpm test:qemu` builds and runs `qemu/` itself, so there is nothing to start by
hand. It needs `qemu-system-riscv32` (`brew install qemu`, or
`apt install qemu-system-misc` on Debian/Ubuntu), the
`riscv32imac-unknown-none-elf` target, and step 3 to have run. It picks a free
TCP port per run; a manual `pnpm qemu` defaults to 7965 and takes
`RMK_QEMU_PORT`. Don't point both at one port — the fixture's serial port serves
one client at a time.

The fixture firmware and WASM client use the same pinned revision unless
you specify `RMK_REPO`. Check local Cargo patches in `.cargo/config.toml`
if either build uses a different revision. Update the pins in
`qemu/Cargo.toml`, `src-tauri/Cargo.toml` and `scripts/build-rynk-wasm.py`
together.

`CI=true` matters for linting: the eslint config detects editors and relaxes
some rules, so a bare `pnpm lint` is more permissive than CI.

## Roadmap

Too many to write

## Acknowledgement

RMK-GUI was based on or inspired by these projects and so on:

- [Tauri](https://github.com/tauri-apps/tauri) A framework for building tiny, fast binaries for all major desktop and
  mobile platforms.
- [Svelte](https://github.com/sveltejs/svelte) A UI framework that compiles components to small, surgical JavaScript.
- [Ark UI](https://github.com/chakra-ui/ark) A headless, accessible component library for building design systems.
- [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) A utility-first CSS framework.
- [Vial-gui](https://github.com/vial-kb/vial-gui) An open-source cross-platform (Windows, Linux and Mac) GUI and a QMK
  fork for configuring your keyboard in real time.
- [RMK](https://github.com/rmk-rs/rmk) Rust keyboard firmware library with layers, macros, real-time keymap editing,
  wireless(BLE) and split support.

## License

RMK-GUI is licensed under either of

- Apache License, Version 2.0 (LICENSE-APACHE or
  [http://www.apache.org/licenses/LICENSE-2.0](http://www.apache.org/licenses/LICENSE-2.0))
- MIT license (LICENSE-MIT or [http://opensource.org/licenses/MIT](http://opensource.org/licenses/MIT))

at your option.
