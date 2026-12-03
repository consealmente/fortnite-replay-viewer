# Vital Replay Viewer desktop update source v0.1.4

Exact decoded source files for the published update overlay, not a standalone installer. v0.1.4 fixes a script initialization-order regression in v0.1.3 that prevented the Map button and its controls from being wired up. Landing review initialization waits for DOMContentLoaded, after app.js has defined its shared helpers. The existing 11-file updater contract is unchanged.

Install via Viewer → Check for updates.
