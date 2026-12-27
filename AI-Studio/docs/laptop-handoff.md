# AI BOX • Laptop handoff

**Prepared, pending release · December 27, 2026.** [Remember a home screen](../README.md#remember-a-home-screen) works in isolated desktop tests. Once released, open AVA Display on the TV or Home on the tablet. Select its light or say or type “Remember the TV” or “Remember my tablet.” Check all three words on the actual device before choosing “Words match.” A saved display reconnects blank on the home network. Each fresh session needs a sharing review. Disconnect pauses it for this desk. Forget removes the saved connection after confirmation. Verify both devices after closing and reopening their apps. Keep matching words and private views out of screenshots.

**Live web update · December 27, 2026.** The [home display release](jupiter-handoff.md#home-display-status) is `9f31c52`. Keep AI BOX 1.0.4 and the tablet launcher installed. The next normal load enables [quiet updates](../README.md#quiet-updates) on the hosted desk and both tablet paths. Browser trials used simulated sessions. Confirm on the physical devices when available. Leave working sessions alone. Check **What's connected?** by keyboard and microphone. A change of home internet address may suppress amber discovery. Manual pairing remains available.

**Home screen lights.** The hosted desktop displays Jupiter, TV and Tablet at the top once signed in. Say or type “What's connected?” or click a light. Amber means the device needs attention. Cyan means Jupiter responded or this controller has an approved connection. Home on the Samsung uses the hosted display page. External stays standalone. The enrolled Roku updated automatically to 1.0.5. Its keypad signaled availability to Jupiter.

**Working on the tower?** Use the [Jupiter handoff](jupiter-handoff.md). The desktop shortcut opens the installed controller independently of this checkout.

Keep the existing Jupiter connector online. On the laptop use [AI BOX for Windows](../electron/README.md) or the [Studio web app](https://jupiter-voice-studio.vercel.app/). Pair on the controller you plan to leave open. Sessions belong to that window. Switching controllers needs a fresh pairing. The laptop keeps the dock, mic, text input and approvals.

**Verified on the laptop, December 27.** Frameless AI BOX 1.0.4 controlled two different public views at once. The owner confirmed both on the Samsung and the Hisense running native [AVA Display 1.0.3](../roku/README.md). Windows Extend is optional. The [Android app](../android/README.md) offers Home for a paired display and External for the full web app. The owner saw both buttons. The verified local APK is 1.2. No ADB version readback was available. See the [task log](tasklog.md) for the full verification record.

## Use the current setup

1. Leave a working session alone. In AI BOX, **Ctrl+Shift+D** opens **Displays**. Choose **Roku TV** or **Samsung tablet** to inspect its connection. The Windows monitor list is separate.
2. If disconnected, open **AVA Display** on the Hisense or **Ava Display → Home** on the Samsung. Pair from the corresponding AI BOX controls, enter the eight digits on that device and compare the four digits privately before approval. The camera QR opens a browser session.
3. Pause one Market Radar item. Use **Move this right** or **Move this up** and review the destination. Reopen Market Radar before choosing a different item for the other screen. Each return card brings back just its own view.
4. After a return, a black screen is normal. Use **OK** on the idle Roku or tap the empty tablet to check the link. If the session has expired, pair the affected device again. The connector limits sessions to eight hours and drops lost connections sooner.

## Original GitHub and Vercel checkpoint

The earlier [display release](https://github.com/zionportal/jarvis_system/commit/6fbb022d7c3673ae54333b4b926838f133e7b4e3) went live on the existing Vercel project on 2026-12-27 UTC. Its predecessor was `7d9b611`. The table records verification before the home display update.

| Evidence | Status at handoff |
| --- | --- |
| Code and browser tests | 70 suites passed, plus the Contacts dialog test. Nine synthesized commands passed local speech recognition. |
| Production | Two simulated receivers exchanged separate test views through the deployed display endpoint and Jupiter. Both acknowledged, paged and cleared. |
| Hardware | The subsequent laptop run verified the tablet, Windows Extend and the native Roku channel. A physical microphone check remains open. |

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

5. The hosted ZIP and TV both matched 1.0.5 after the [automatic update](jupiter-handoff.md#home-display-status). Prefer the **AI BOX** desktop shortcut. For the browser fallback, use the existing signed-in browser profile. Let the owner sign in privately if needed. Keep credentials and pairing codes out of screenshots, chat and logs.

## Repeatable checks for a new controller

Use a public Market Radar item or a harmless sample. Leave sharing confirmation on. Treat each quoted command as both a text and voice test using the primary mic. Basic display directions are routed locally without a paid chat call. Use the owner to speak if microphone input is unavailable.

- [ ] **Right.** On the laptop say or type “Open screens.” Select **Tablet → Pair tablet**. Scan the QR code on the tablet or enter the eight digits at [Ava Display](https://jupiter-voice-studio.vercel.app/screen.html). Compare the four digits privately on both devices before choosing **Numbers match**. Keep the tablet viewer visible. Windows Extend is unnecessary for this path.
- [ ] **Confirm and return.** Open Market Radar. Try “Move this right” and “Cancel sharing.” Verify no content moved. Repeat and say “Confirm sharing.” Check that the tablet alone shows the selected view and the laptop retains its dock. Try “Bring it back from the tablet.” Verify the source and destination before continuing.
- [ ] **Above.** Use the installed [Roku channel](../roku/README.md) and choose **Pair Roku TV**. If using Windows Extend instead, position the TV above the laptop, select **TV → Open Windows TV window** and verify the empty window is on the TV before confirming. Use one TV connection at a time.
- [ ] **Both.** With both paired, try “Move this up,” “Move this from the TV to the tablet,” and “Bring it back from the tablet.” Confirm each transfer. Check the receiving screen before counting a move as successful. Verify different views can stay on each screen. Try “Clear both screens.” Disconnect test sessions when finished, leaving the owner's existing sessions intact.

If a check fails, record the first failing step and a redacted error. Verify the site, signed-in session, Jupiter availability and whether the display is visible. A code lasts three minutes. Reopen Screens and generate a fresh one if necessary. Only selected Ava reading views transfer. General Windows apps need an extended display.

## Continuing development

- The host uses `screens.js`, `screen-links.js`, `screen-content.js` and `screen-intent.js`. The viewer uses `screen.html`, `screen-receiver.js` and `screen-view.js`. The server paths are `api/workspace.js`, `api/display.js`, `api/_lib/screens.js` and `bridge/screen_pair.py`. Native TV sources are under `roku/`.
- Run the [relevant fixture checks](../README.md#checks) before changing a working release. Run `python roku/build.py` from `AI-Studio` only when rebuilding the channel. The generated ZIP is excluded from Git.
- Preserve the existing owner, integrations, data, desktop DOT folder and standalone deployment. GitHub and Vercel are separate. A handoff or pairing test needs no redeployment. Review the target, authority, preview and rollback point before any future deployment.
- Record verified results and the next unfinished step in the [task log](tasklog.md). Keep updates short, remove identifying information and avoid duplicating work. Keep voice and text equivalent. Ask before spending money or making consequential changes.
