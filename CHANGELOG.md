# Changelog

## 2.0.0 · Creator Update

- Rebuild the desktop workspace with Warm Canvas, Soft Graphite and system theme tracking, local Geist fonts and the original layered mark in four palettes.
- Add a skippable introduction, recent projects, searchable and sortable instances, a gallery, connection shortcuts and a shared OBS WebSocket panel.
- Separate view zoom and backgrounds from broadcast settings. Resize inspectors, file tree, preview and console with pointer or keyboard. Keep the active code document while switching palettes.
- Add searchable chapters, code copy, live opt-in palettes for author controls and confirmations for destructive configuration changes.
- Keep existing profile format, Browser Source addresses and official widget presets. Store layout preferences and system theme selection separately.

- Add Creator Studio with project drafts, CodeMirror, file and asset tools, preview, console, formatting and event simulation.
- Import folders, ZIP and portable .owidget packages, review requested permissions and install compatible updates with settings migration.
- Add a community library, transparent OBS sources, live native, custom and hybrid controls, instance presets and optional .oconfig asset transfer.
- Share permitted music, Twitch, timer and OBS metadata through Overlay SDK 1.0. Isolate third-party documents and scope storage to each instance.
- Ship Developer Center, a developer guide, JSON schemas, TypeScript declarations and five editable sample packages.

## 1.7.0

- Add Countdown with Cinematic, Orbit, Island and Flip Clock presets, seven modes, phase previews and optional local sound.
- Share one recoverable timer across Browser Sources. Add smooth frame-based progress, Adaptive Island and Now Playing metadata.
- Add optional OBS WebSocket Program scene changes with a source guard, cancellation and a persistent action journal.

## 1.6.0

- Add Stream Chat with Bubble, Glass, Minimal and Terminal presets, offline previews and transparent OBS output.
- Group consecutive messages, collect reactions from distinct viewers and pin a message locally in Spotlight.
- Share Twitch authorization with Stream Activity, read native emotes and badges, and apply moderation events to all chat views.
- Stop relaying live chat if Twitch moderation events become unavailable, and make test deletion target messages still shown after Hype ends.

## 1.5.1

- Add direct access to Twitch Developer Console and a manual activation option when opening the browser fails.
- Keep Twitch device authorization active after a browser launch failure and explain rejected Client IDs.

## 1.5.0

- Add Stream Activity with seven alert types, four animated presets, per-widget queues, combos, local sounds and offline simulations.
- Connect Twitch through device authorization and EventSub WebSockets. Store tokens in Electron safeStorage.
- Add a dedicated transparent OBS source with live configuration, optional test sends and queue controls.

## 1.4.2

- Add a per-widget option to show the current Spotify title and artist from Windows in OBS. The existing source URL keeps working.

## 1.4.1

- Prefer a playing OBS-compatible Windows session when Spotify is also playing.
- Explain empty OBS output in the editor and provide a button to switch to demo music without replacing the Browser Source URL.

## 1.4.0

- Show Update with the installed and incoming versions in the Windows installer. Keep the existing installation folder, user settings and OBS URLs.
- Keep the regular first-install wizard, show Reinstall for an identical version and warn before installing an older build.
- Add installer decision tests and verify profile preservation on a clean Windows runner.

## 1.3.1

- Fix nearly motionless rhythm bars on tracks with compressed peaks, quiet passages after loud sections and high sensitivity settings.
- Recover from a stalled Windows meter and verify rendered bar height in both desktop previews and browser sources.

## 1.3.0

- Drive the seven Now Playing bars from Windows audio session peaks and transient detection.
- Add per-widget sensitivity, display the active meter source and automatically follow audio device changes.
- Send only the seven bar intensities to OBS. Demo tracks retain their simulated animation.
- Refresh existing Browser Sources once after updating.

## 1.2.0

- Link Windows players for Yandex Music, Apple Music and YouTube Music, with saved selections and direct links to the services.
- Follow the active Windows media session automatically, prefer a playing app, update late artwork and clear stale covers on app changes.
- Preview Windows Spotify metadata privately without changing the existing OAuth connection.
- Keep a single installer in release and stage packaging files under dist/package.

## 1.1.0

- Styled color picker with HEX input and swatches, keyboard-accessible menus and font previews.
- Original artwork from a selected Windows media player, plus a private Spotify preview in the editor.
- Automatic scaling to the OBS Browser Source, with manual scaling available in the editor.
- Persistent Russian and English interface, light and dark themes.

Refresh existing OBS Browser Sources once after updating. Existing URLs are preserved.

## 1.0.0

Initial Windows release of Overlay Studio.

- Overview, Widget Library, My Overlays, Connections and Settings.
- Now Playing widget with Glass, Solid and Adaptive presets.
- Live editor with isolated playback simulations and automatic saving.
- Loopback HTTP server, transparent OBS page and WebSocket updates.
- Persistent overlay IDs, configuration validation, system tray and startup settings.
- Spotify PKCE connection for personal viewing in Connections.

Spotify content is restricted to the local Connections panel. OBS uses demo tracks. The installer is unsigned.
