# AI BOX for Windows

AI BOX loads the existing Studio deployment and Jupiter connector. The installed desktop shortcut opens one controller. The web app and the Android viewer continue to work independently.

## Hosted updates

The shortcut still opens the original local AI BOX profile. A normal launch loads the latest Studio desk. Once the [quiet update client](../README.md#quiet-updates) is loaded, an empty desk can refresh itself when a new release is confirmed. A running conversation, unsaved audio, pending approval or display connection defers the refresh. Do not reload to force an update during a session.

This updates the desk and its tools. Replacing the Windows executable or the native display panel requires a separate native release. The current portable, unsigned build has no trusted installer feed. Never pass an executable or an arbitrary update URL from the hosted view into the shell.

## First use

1. Open **AI BOX**. In Studio choose **Settings → Sign in** and use the owner account inside this window. The desktop uses its own persistent session. Browser cookies, audio projects and local history do not transfer. Email links may open in the default browser.
2. Click the monitor icon below the left dock or press **Ctrl+Shift+D**. Choose **Samsung tablet** or **Roku TV** to open its Studio controls. You can also use **Settings → Screens**. Finish an open sharing review before switching. The online indicator refers to the Studio page. The lower Windows TV list shows monitors available to Windows Extend. Native devices use the buttons above it.
3. For Android, open Ava Display and tap **Home**. For Roku, open AVA Display. Use [Remember a home screen](../README.md#remember-a-home-screen) to compare three words once and reconnect automatically. For manual pairing, choose **Use a code instead**, **Pair tablet** or **Pair Roku TV**. Enter the eight digits on the receiver and compare the four digits on both screens before approval. Leave sharing review enabled.
4. For a Windows TV, connect it with **Windows+K**, then choose **Windows+P → Extend**. Check the target under **Displays**, especially if there is more than one monitor. Choose **Settings → Screens → TV above → Open Windows TV window**. The app places the empty receiver itself. When the TV alone reads **TV above**, choose **Use this TV window**.
5. Try a paused public Market Radar signal. Say or type **Move this right** for Samsung or **Move this up** for TV. Review and confirm on the laptop. The return button restores the view and clears that display. Reopen Market Radar before choosing a different signal for the other display.

Use either the native Roku channel or Windows Extend for a given TV. Leave the controller and viewers open. A disconnected monitor closes the desktop TV window. Choose a fresh target and reopen it once Windows detects it again.

## Window controls

Studio fills the window without a title bar. Drag the dotted grip above the monitor icon or the **Displays** heading to move the window. Double-click either to maximize or restore it. The Displays panel contains minimize, maximize or restore, and close. **Escape** or **Hide panel** returns to the full workspace. **Alt+F4** closes the app.

## Desktop icon for the existing Windows 1.0.4 installation

On the laptop, run `pwsh -NoProfile -File .\Set-AiBoxIcon.ps1` from this folder to preview. Add `-Apply` to update the current user's existing **AI BOX** desktop shortcut. The tool requires a local shortcut targeting `%LOCALAPPDATA%\Programs\AI BOX\1.0.4\AI BOX.exe`. It stores a copy of the new icon alongside the version folders and verifies the shortcut's launch settings and grouping before replacement. Repeating the command with the same icon leaves the shortcut alone.

This keeps the app, profile and display sessions running. Existing taskbar pins and the installed executable keep their own icons. A future native package will embed `icon.ico`. Use Node 24 and `node tools/icon.cjs` to regenerate it. The Windows check `pwsh -NoProfile -File .\test\icon.ps1` uses temporary shortcuts.

## Build and verification

On Windows x64 use Node 24. Run `npm ci` in this folder, then `npm test` and `npm run smoke`. Use the npm command so the terminal waits for the GUI process. The test writes its results to `reports/smoke.txt` even if the terminal closes. Check the final line for `PASS complete` before running `npm run package`. The Electron binary is downloaded on first use. The versioned output is in `dist`. Keep the whole application folder together. Move older build output out of the target directory before packaging the same version again.

The integration test uses a separate, temporary profile and an in-memory origin serving the real display scripts with a synthetic controller. It tests full-height bounds, resizing, dock clicks, keyboard access, offline retry, isolated windows, default media permissions, a missing monitor, the opener handshake, sample rendering, clearing, monitor loss and cleanup. The test enables painting behind other windows so Chromium updates the panel geometry during the run. Confirm `PASS complete` in `reports/smoke.txt`. It cannot certify a physical TV, signed-in owner, voice commands or the native Roku app.

Only the local dock and panel have a preload bridge. The remote Studio view and TV run sandboxed with no Node integration. The owner approves microphone access and external web links. No account or signing secret is part of the package. The local Windows build has no publisher signature.
