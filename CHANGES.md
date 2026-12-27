# Changes to DeskDive

This copy adds Windows. All of DeskDive's code is in `motor/`, already changed, so the Windows
installer gets no code from another repository. `patches/deskdive.patch` holds the same
changes for the Mac installer.

On top of the table below, for Windows:

| File | Change |
| --- | --- |
| `src/overlay/win32.rs` | The Pill can be dragged and reports the press being let go. |
| `src/desktop/win32/input.rs` | During a review, a plain Return answers it and does not reach the app behind. |
| `src/desktop/mod.rs` | The review state is used on Windows too. |
| `src/mcp.rs`, `src/control/gate.rs`, `src/control/mod.rs`, `src/control/owner.rs`, `src/control/owner/review.rs`, `src/control/work.rs` | A host can have any action held for a yes (`ask`), judges keys and texts itself, and can give more time to answer. An ordinary client cannot use these. Stop in the bar is passed on to the host. |
| `src/desktop/win32/input.rs` | Ctrl, Alt or Shift alone, and the hotkey for the microphone, are not the user taking over. |
| `src/overlay/mod.rs`, `src/overlay/render.rs`, `src/control/canvas.rs`, `src/control/owner.rs`, `src/models/brain/tools.rs` | New shapes for a host: a free line and a text in any colour and size, in pixels of the desktop. `fresh` first in a list replaces what was there. |
| `src/mcp.rs`, `src/control/mod.rs`, `src/control/owner.rs` | `deskdive/rest`: the host has finished, so moving the mouse is no longer taking over and does not wipe drawings. |
| `src/overlay/voice.rs` (new), `src/mcp.rs`, `src/overlay/bar.rs`, `src/overlay/render.rs`, `src/overlay/native.rs`, `src/overlay/layout.rs`, `src/overlay/mod.rs` | The host sends what it hears. The bar shows it as sound waves with a few words. Drawings are thicker, and text can be large. |
| `src/desktop/win32.rs`, `src/desktop/win32/input.rs`, `src/desktop/driver.rs` | Typing stops when another window comes to the front. Signs such as `?` and `>` press Shift as well. Swapped mouse buttons and displays of different scale are taken into account. A short rest before scrolling. |
| `src/overlay/bar.rs`, `src/overlay/voice.rs`, `src/overlay/render.rs`, `src/overlay/native.rs`, `src/overlay/layout.rs`, `src/overlay/mod.rs`, `src/mcp.rs`, `src/control/mod.rs`, `src/control/owner.rs` | A Bypass button for a host that says whether its bypass is on, with an orange edge while it is. A press is only passed on to the host. |
| `src/desktop/win32/input.rs` | A click of the host's own drawing hand does not press buttons of the bar either. |
| `src/control/native.rs` | Opening a link no longer counts as failed, because `explorer.exe` always reports 1. |
| `src/desktop/driver.rs`, `src/desktop/win32.rs`, `Cargo.toml`, `tests/sensory_fluidity_suite.rs` | The pointer takes half the time to get to a click. A drag keeps its speed. Windows gives this program a clock of 1 ms, so the rest between two letters is the 15 ms that was meant. |

Claude Dive builds DeskDive from commit `bea062db9e93bc136875e3a00cb411fd57bcabb8` with
`patches/deskdive.patch`. Each changed file says so at the top, as the Apache
License asks.

| File | Change |
| --- | --- |
| `src/control/owner.rs` | The hand leaving the mouse after Confirm is not a takeover. Clicks, keys, scrolling and later movement still are. Return confirms a review. |
| `src/control/owner/review.rs` | Marks when a review is open, and passes on where the action lands. |
| `src/control/gate.rs` | Before a confirmed action, checks the window in front and the spot being clicked, instead of cancelling on any changed pixel. Targets that still have to be found keep the original strict check. |
| `src/control/work.rs` | Uses the same check. |
| `src/desktop/mod.rs` | Names the confirming Return and tracks whether a review is open. |
| `src/desktop/macos/monitor.rs` | During a review, catches a plain Return so it does not also reach the app behind. |
| `src/mcp.rs`, `src/control/mod.rs` | For a host program that opts in: it can pass on the user's own approval or pause, and receives what is typed into the bar. These are not tools, so no model can call them. |
| `src/interactive.rs` | Handles the new event for typed text. |
| `src/ui_copy.rs`, `src/overlay/render.rs` | The name in the bar, and the colours of Reflow. |
| `src/overlay/bar.rs` (new), `src/overlay/mod.rs` | For a host program that opts in with `DESKDIVE_BAR_FILE`: the Pill can be moved and shown in three sizes, kept in that file. A review, a pause, typing and the stopped state always get the full Pill, and Stop is always shown while an action runs. Includes tests. |
| `src/overlay/layout.rs`, `src/overlay/render.rs` | The layout carries the size buttons, which are drawn as − and +. |
| `src/overlay/native.rs` | Applies the chosen size and spot, and handles a press being let go. A press on the Mini dot opens the Pill instead of starting to type. |
| `src/overlay/macos/appkit.rs` | The Pill follows a drag and reports the press being let go. Presses still act the moment they land, so Stop is never delayed. |
| `tests/host_suite.rs` (new), `tests/mcp_suite.rs`, `tests/control_suite.rs` | Tests for the above. One test that expected a single changed pixel to cancel now expects the opposite. |

Everything in `src/`, and `install.sh`, is Claude Dive's own code.
