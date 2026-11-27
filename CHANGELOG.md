# Changelog

What each version of `botmaker-remote` changes, in a few bullets. The top section becomes the GitHub Release
notes (`tools/changelog-section.sh`), and the release refuses a version with no notes here.

Sections are `## [x.y.z] — YYYY-MM-DD`, newest first. Releases up to 0.5.0 have their notes on their GitHub
Release only.

## [Unreleased]

### Added

- **An input row under the terminal**: a `!` toggle (Claude's bash mode: the line is sent as `!<line>`), a text field
  that sends on Enter, and ▲▼ through the last 30 lines sent. A failed send keeps the line and says why.
- **⇄ in the terminal's header continues the conversation under another account**: pick one from the list with its
  usage, and a new window opens on `claude --continue` in the same directory and shows at once. The old window keeps
  running and its terminal stays one tap away in the list.
- **The terminal's header shows the account**: `label · 5h 19% · 7d 40%`, refreshed every minute.
- Keys: Shift+Tab, ←, →, Ctrl+D beside Esc, Tab, ↑, ↓, Ctrl+C, Enter. The server accepts only these.
- ⤓ in the header leaves scroll mode (`POST /api/sessions/{i}/live`), so a stray drag is never stuck.

### Changed

- Quick replies are edited in an in-app sheet, not a `prompt()` dialog.
- The terminal's height leaves room for the measured input row and key bar.

Needs `botmaker-remote-claude` with the key allow-list and `/live` (its `[Unreleased]`).

## [0.6.1] — 2026-11-16

### Fixed

- The release carries its APK again. v0.6.0 published none: the tag's job found the release page sluice had
  written and refused to add to it. It now attaches the APK and leaves the notes.

## [0.6.0] — 2026-11-10

### Changed

- The GitHub Release notes come from this file's section for the version, as in every other BotMaker
  repository, no longer from the commit log.
