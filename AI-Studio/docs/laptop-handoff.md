# AI BOX • Laptop handoff

Open [Ava](https://jupiter-voice-studio.vercel.app/) on the laptop. Keep the existing Jupiter connector online. The next job is to verify a real laptop → tablet transfer, then bring in the TV. The laptop is the only place for the dock, mic, text input and approvals.

## Where we stopped

The last verified [display release](https://github.com/zionportal/jarvis_system/commit/6fbb022d7c3673ae54333b4b926838f133e7b4e3) went live on the existing Vercel project on 2026-12-27 UTC. The previous web release was `7d9b611`. Later documentation commits can be ahead of the live app. Check for newer releases before acting.

| Evidence | Status at handoff |
| --- | --- |
| Code and browser tests | 70 suites passed, plus the Contacts dialog test. Nine synthesized commands passed local speech recognition. |
| Production | Two simulated receivers exchanged separate test views through the deployed display endpoint and Jupiter. Both acknowledged, paged and cleared. |
| Hardware | Windows Extend was reported working. Roku developer mode was verified. The native app installation, actual tablet pairing, real microphone and simultaneous physical transfers still need confirmation. |

Git carries the implementation, tests and this checkpoint. Sessions, credentials, browser-local audio history, client data and installed connector state remain on their original systems. A fresh checkout requires no replacement project, database migration or local connector.

## Start on the laptop

1. Confirm this session controls the Windows laptop. If the session is running on Jupiter, it cannot arrange the laptop's displays. Check for an existing `zionportal/jarvis_system` checkout before cloning. Inspect the remote, branch and working tree. Keep existing edits. On clean `main` use `git pull --ff-only origin main`.
2. If no checkout exists, use a free directory and run the following commands from its parent. This loads the web project while leaving the original desktop application alone.

   ```powershell
   git clone --filter=blob:none --sparse https://github.com/zionportal/jarvis_system.git
   Set-Location -LiteralPath .\jarvis_system
   git sparse-checkout set AI-Studio
   ```

3. Read the [Studio README](../README.md), especially [Screens](../README.md#screens), and the [working task log](tasklog.md). Follow the user's current instructions. Treat the examples here as context. Keep unrelated projects and pending actions untouched.
4. If Python 3.9+ is available, run this read-only check from the repository root. Omit `--live` for local files only. With `--live` it compares public display files and the Roku ZIP with the checkout, without using a browser session or running the downloaded content. If Git or Python is unavailable, use the linked instructions and continue with browser checks. No installations are needed for pairing.

   ```powershell
   python -B AI-Studio/tests/check_laptop.py --live
   ```

5. Use the existing signed-in browser profile on the laptop. If needed, let the owner sign in privately. **Settings → Install Ava** is optional. Pairing works in the browser. No Google credentials are needed on a display. Do not copy Jupiter's credentials or expose codes in screenshots, chat or logs.

## Verify one display at a time

Use a public Market Radar item or a harmless sample. Leave sharing confirmation on. Treat each quoted command as both a text and voice test using the primary mic. Basic display directions are routed locally without a paid chat call. Use the owner to speak if microphone input is unavailable.

- [ ] **Right.** On the laptop say or type “Open screens.” Select **Tablet → Pair tablet**. Scan the QR code on the tablet or enter the eight digits at [Ava Display](https://jupiter-voice-studio.vercel.app/screen.html). Compare the four digits privately on both devices before choosing **Numbers match**. Keep the tablet viewer visible. Windows Extend is unnecessary for this path.
- [ ] **Confirm and return.** Open Market Radar. Try “Move this right” and “Cancel sharing.” Verify no content moved. Repeat and say “Confirm sharing.” Check that the tablet alone shows the selected view and the laptop retains its dock. Try “Bring it back from the tablet.” Verify the source and destination before continuing.
- [ ] **Above.** Use the existing Windows extended TV window first if available. Position the display above the laptop in Windows Display settings. In Screens select **TV → Open Windows TV window** and verify the empty window is on the TV before confirming. For the independent Roku option use the [Roku instructions](../README.md#screens) and the [live channel ZIP](https://jupiter-voice-studio.vercel.app/ava-roku.zip). Keep the installer password private and preserve any unrelated developer app. Use one TV connection at a time.
- [ ] **Both.** With both paired, try “Move this up,” “Move this from the TV to the tablet,” and “Bring it back from the tablet.” Confirm each transfer. Check the receiving screen before counting a move as successful. Verify different views can stay on each screen. Try “Clear both screens.” Disconnect test sessions when finished, leaving the owner's existing sessions intact.

If a check fails, record the first failing step and a redacted error. Verify the site, signed-in session, Jupiter availability and whether the display is visible. A code lasts three minutes. Reopen Screens and generate a fresh one if necessary. Only selected Ava reading views transfer. General Windows apps need an extended display.

## Continuing development

- The host uses `screens.js`, `screen-links.js`, `screen-content.js` and `screen-intent.js`. The viewer uses `screen.html`, `screen-receiver.js` and `screen-view.js`. The server paths are `api/workspace.js`, `api/display.js`, `api/_lib/screens.js` and `bridge/screen_pair.py`. Native TV sources are under `roku/`.
- Run the [relevant fixture checks](../README.md#checks) before changing a working release. Run `python roku/build.py` from `AI-Studio` only when rebuilding the channel. The generated ZIP is excluded from Git.
- Preserve the existing owner, integrations, data, desktop DOT folder and standalone deployment. GitHub and Vercel are separate. A handoff or pairing test needs no redeployment. Review the target, authority, preview and rollback point before any future deployment.
- Record verified results and the next unfinished step in the [task log](tasklog.md). Keep updates short, remove identifying information and avoid duplicating work. Keep voice and text equivalent. Ask before spending money or making consequential changes.
