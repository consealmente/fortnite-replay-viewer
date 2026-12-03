# Vital Replay Viewer — desktop update source v0.1.2

This directory contains the exact decoded files from the published `Vital-Viewer-App-Update.json` update, including `desktop/main.js` and `desktop/updates.js`. The original release package and release workflow remain unchanged.

**This is an update overlay, not a complete standalone checkout.** It must not be built or distributed as a complete installer: the installed desktop app also contains backend modules (such as `src/auth.js`, `src/paths.js`, and `src/maps.js`), the replay parser, additional frontend files, assets and runtime dependencies not included in this update. The older `consealmente/fortnite-2d-replay-viewer` repository is not a verified matching base for this overlay. Import the full current desktop source before building a new release.

Published update: https://github.com/consealmente/fortnite-replay-viewer/releases/tag/v0.1.2

Source manifest commit: 77c428ee89552659a5dd4ecd2cd64a632a5df9f4
