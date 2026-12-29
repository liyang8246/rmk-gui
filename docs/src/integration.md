# Integration with rmk-gui

Source: `rynk/rynk-wasm/README.md`, `rynk/rynk-wasm/index.html`

## Overview

rmk-gui integrates `rynk-wasm` as its core communication layer with RMK
keyboards. The split is deliberate: the browser/Tauri page owns the transport
(WebUSB or WebHID), and `rynk-wasm` owns the protocol state machine.
Browser permissions, chooser UI, stream locks, and hot-plug events stay in JS;
request/response typing, topic handling, and protocol validation stay in Rust.

The reference implementation is `rynk/rynk-wasm/index.html` — study it as the
canonical example before building rmk-gui's integration layer.

## Architecture

```text
rmk-gui (Tauri/Svelte)
  │
  ├── User gesture → navigator.usb.requestDevice() / navigator.hid.requestDevice()
  ├── JsByteLink { label, send, recv } — owns browser transport
  ├── rynk-wasm pkg (wasm-pack output)
  │   ├── connect(link) → RynkClient
  │   ├── Typed methods (get_key, set_key, get_layout, etc.)
  │   └── next_topic() → TopicEvent (layer changes, WPM, etc.)
  └── Topic pump loop → UI state updates
```

The object passed to `connect(link)` only needs this shape:

```js
{
  label: "My keyboard", // display name; rynk-wasm reads it, never sets it

  async send(bytes) {
    // Uint8Array from wasm -> browser transport
  },
  async recv() {
    // Browser transport -> Uint8Array for wasm.
    // Return an empty Uint8Array only when the link is closed.
  },
}
```

Closing the link is the page's job: `rynk-wasm` never calls a `close` method
and does not require one. Give the link your own `close()` and call it on
every exit path — including a rejected `connect()` — releasing the device and
waking any pending `recv()`, which then returns the EOF empty array.

## Connect Recipe

To grant access to a new browser device, call `requestUsbDevice()` or
`requestHidDevice()` from a click handler. Use `discover()` from
`src/rynk/index.ts` to list granted devices and native transports.

The application's `deviceStore.connect(info)` opens the selected transport.
The keyboard store calls `connectClient(link)` to load the bundled WASM
client and [check the protocol version](./rynk-wasm/js-byte-link.md#the-version-probe).
After the handshake, it loads capabilities, configuration and status.
A request that receives no response and makes no further writes for 15
seconds ends the session, even if a USB receiver remains connected.

## Capability-Based UI Gating

Use the `get_capabilities()` result to show or hide UI sections. A capability
flag tells you whether a feature exists on this keyboard; calling a method
gated behind a missing capability returns an `Unsupported` error (with
`e.name === "Unsupported"`, nothing sent on the wire), but the link stays
alive — it is not a fatal error.

| Capability                  | `false` means                                          |
|-----------------------------|--------------------------------------------------------|
| `ble_enabled`              | Hide BLE profiles and their controls.      |
| `bulk_transfer_supported`  | Use single-key get/set instead of bulk.              |
| `is_split`                 | Hide peripheral status.                               |
| `storage_enabled`           | Hide storage reset.                                   |

Query battery status on every transport. Use `ConnectionStatus.selected` and the indexed `ble` array to display profile selection and link state.

The reference implementation maps `Unsupported` to a neutral glyph (not an
error):

```js
async function show(label, fn) {
  try {
    const v = await fn()
    // render value
  }
  catch (e) {
    const kind = (e && e.name) || 'Error'
    // Unsupported -> unavailable (not an error), Rejected -> warning, else error
  }
}
```

## Topic Pump Loop

Topic pushes (layer changes, WPM updates, etc.) are pulled, not delivered by
callback. Drive `next_topic()` in a loop. It parks until the next recognized
topic and rejects with `Disconnected` at EOF. The session is full duplex: the
parked pump loop and request calls run concurrently on the same client.

```js
async function pumpTopics(client) {
  try {
    for (;;) {
      const event = await client.next_topic()
      // Update UI: LayerChange -> highlight layer, WpmUpdate -> WPM display, etc.
    }
  }
  catch (e) {
    // Disconnected — teardown owns UI reset
  }
}
```

The topic queue holds 8 events (`TOPIC_QUEUE_CAPACITY`); when the pump lags,
the oldest event is dropped silently — there is no drop counter. Treat topics
as hints, and re-read critical state via the matching `Get*` snapshot method
whenever the UI must be consistent (e.g. after resuming from a stall).

## Disconnect & Reconnect

### Disconnect

Detach the session from the UI before closing its link. Closing the link
wakes the parked topic reader. Wait for the topic loop and pending client
requests to settle before calling `client.free()`.

### Auto-reconnect

At startup, the app tries to connect when it finds exactly one device and
auto-connect is enabled. An explicit disconnect suppresses that behavior
until the user selects a device again. A USB receiver can stay connected
while its keyboard restarts. The version probe retries `NotReady` for up to
eight seconds and lets the user cancel.

## Lock Gate UI

Some commands (e.g. `get_matrix_state`) are gated behind a lock. When the
keyboard is locked, these return `Rejected` with `e.name === "Rejected"`.

### Lock states

```js
const status = await client.get_lock_status()
```

- **`status.locked && status.key_positions.length === 0`** — permanently locked.
  The user must set `[host].unlock_keys` in `keyboard.toml` and reflash; there
  is no runtime unlock path.
- **`status.locked && status.key_positions.length > 0`** — show the unlock
  button. The user must hold the listed physical keys.

### Unlock ceremony

Poll `unlock_poll()` every ~150ms while the user holds the challenge keys.
`remaining_keys` counts down; when it reaches `0`, the keyboard is unlocked.

```js
const start = await client.get_lock_status();
if (!start.locked) return; // already unlocked
if (start.key_positions.length === 0) {
  // permanently locked — set [host].unlock_keys in keyboard.toml
  return;
}
for (;;) {
  const s = await client.unlock_poll();
  if (!s.locked) { /* unlocked */ break; }
  // s.remaining_keys counts down
  await new Promise((r) => setTimeout(r, 150));
}
```

The firmware unlock window lapses ~500ms after polls stop. To cancel, simply
stop polling.

## Full Keymap Sync

Use the capability flags to choose the sync strategy:

- **If `bulk_transfer_supported`** — call the whole-resource pagers
  `read_all_keymap()` / `write_all_keymap(actions)`. They page
  `get_keymap_bulk` / `set_keymap_bulk` internally with up to four requests in
  flight (`MAX_IN_FLIGHT` concurrent lanes, not a sequential loop), and return
  or accept a flat `KeyAction` array of length
  `num_layers * num_rows * num_cols` in layer-major, then row, then column
  order. `read_all_combos` / `write_all_combos` and `read_all_morses` /
  `write_all_morses` follow the same pattern, and `get_layout` reads its
  layout-blob pages concurrently the same way.
- **If not** — fall back to per-key `get_key(layer, row, col)` /
  `set_key(layer, row, col, action)`; the bulk endpoints (pagers included)
  return `Unsupported` without sending anything.

Use the capabilities (`num_layers`, `num_rows`, `num_cols`) to iterate the
keymap grid.

## Macro Handling

`read_macro(index)` returns one whole macro as a `MacroOp[]`, empty for an
unset slot; iterate `index` below `max_macros`. `write_macro(index, ops)`
replaces it. All slots share `macro_space_size` bytes, and `macro_size(ops)`
gives one macro's share; a write that doesn't fit is refused, as is any write
when `macros_writable` is false.

## Reference Implementation

`rynk/rynk-wasm/index.html` is the canonical reference. It demonstrates:

- Version probe flow (`probeVersion` to `loadCore` to `connect`)
- Topic pump loop
- Auto-reconnect via `getPorts()` / `getDevices()`
- Transport-disconnect handling
- Unlock ceremony UI
- Capability-based show/hide of features

Study it before building rmk-gui's integration layer. The `index.html` file
contains a complete WebHID `JsByteLink` (BLE keyboards over the OS HID link:
usage page `0xFF14`, fixed 32-byte reports whose zero padding decodes as empty
COBS frames the Rynk deframer discards). Its Web Serial button is legacy — it
dates from the earlier CDC transport and does not reach current firmware — and
there is no upstream WebUSB link: rmk-gui's WebUSB `JsByteLink` lives in
`src/rynk/web.ts`.
