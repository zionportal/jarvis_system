# Ava Display on Roku

Open **AVA Display** on the home network. A remembered TV checks in with Jupiter directly, even with AI BOX closed on the laptop. The app can still say **Waiting for laptop** briefly while connecting. When connected, the TV shows **TV connected** and goes dark at idle. Press **OK** then to check status. On the waiting screen **OK** opens manual pairing instead. Only the first match needs the signed-in desktop to compare words.

## Events review

Version 1.0.11 adds the bridge artwork and shared timing for the [Events sample](../README.md#resting-displays). Only the exact synthetic three-appointment frame activates this layout. The TV cycles through A Focus, B Agenda, C Wide and D Columns every 24 seconds. Up and Down step and hold the current device. OK toggles hold and resume. On resume, the TV uses Jupiter’s elapsed time to find the group’s current layout. Right opens details. Left returns to the design. Back disconnects.

During a displayed frame the receiver requests the native screensaver hold where supported. It releases that request when cleared. It never changes system settings or simulates remote presses. Physical behavior beyond the observed test window still depends on the TV.

## Expanded campaign

On a Ready, remembered Home connection, saying or typing **Expand** on the laptop opens the native overview directly. Press **Right** or **Down** to read the detailed cards and **Left** or **Up** to return to the overview. **Back** disconnects. Other views and older campaign frames keep the regular card layout. The laptop retains the dock and all editing controls.

The bundled `images/campaign.jpg` supplies static instrument artwork, including decorative media illustrations. The package contains no saved project readings or client files. While the campaign is expanded, the channel redraws when the selected keyword or saved summary changes. It shows the keyword, ranking, history, competitors, next action and asset states. A new connection starts blank and waits for a new command.

The waiting screen checks in at most once every 20 seconds. Each check has a 7.5-second timeout. The keypad pauses these checks and takes priority over any late reply. The TV keeps the same opaque, expiring registry ticket as 1.0.6. It never saves the pairing code, session grant or shared content.

Use the native channel for TV above without Windows casting. Keep Jupiter online. For the [local display console](../README.md#project-from-jupiter-with-the-laptop-closed) append **--tv** to status, identify, show or clear. A projection from the tower occupies only the TV. The signed-in desk can attach when idle and still owns all editing. No Google or Studio password belongs on this TV.

## Private updates on Jupiter

Before staging 1.0.11, update the matching connector modules and use the existing idle restart procedure. The validator recognizes the legacy, campaign and two-bridge-artwork archives against their manifest versions. `events_art.py` uses the local Studio renderer to prepare the two images. `build.py` packages the committed images. Only the enrolled TV on idle Home can install a locally staged package.

The owner approved private AVA Display updates only for the enrolled 65-inch Hisense. The local developer workstation uses Roku's [installer](https://developer.roku.com/dev/docs/developer-setup) and [developer query tools](https://developer.roku.com/dev/docs/rsg-sdk-rk-ecp). These checks run outside the TV app. No publisher account, web hook, public desktop port, scheduled job or subscription was added.

1. **Enroll once.** On Jupiter, run `python -B roku/setup_updates.py` from AI-Studio under the Windows account running the connector. Discovery requires exactly one matching, powered developer TV. The password goes only in the private form. The installer checks it with HTTP Digest on the trusted local network. Windows DPAPI protects the local profile under `%LOCALAPPDATA%\AI-Studio`. Never put the password in shell arguments or a server setting. An existing profile blocks replacement.
2. **Release on Jupiter.** Build and test the channel as usual. Include `ava-roku.zip` in the existing Studio deployment. After verifying that release, run `python -B roku/build.py --stage-update` as the developer's final release step. This stages the locally built archive only if the production download is byte-identical. Ordinary local builds and Git pushes cannot install software. A changed build must have a higher manifest version.
3. **Wait for idle.** The existing connector checks for the local profile and staged ZIP. It requires the enrolled identity, an existing AVA Display developer slot, a lower version, no screen session or waiting signal, and an idle Roku Home menu with no playback for at least two minutes. If the TV denies inventory or playback checks, check **Settings → System → Advanced system settings → Control by mobile apps → Network access → Enabled**. Leave the TV on Home when convenient. It may launch AVA after installation. No keypress, forced close, power, reboot, uninstall or unrelated developer install is issued.
4. **Verify.** The connector rechecks the public bytes, local file, identity, slot and idle status before upload. It validates the version and the authenticated installer's package checksum afterward. The local `roku-update-status.json` includes the release digest, version, timestamp and result only. A pending `verifying` receipt survives process restarts. If an upload is uncertain the worker reads the inventory again instead of sending it twice. A different app, unverifiable identity or a changed public download blocks replacement.

If an update seems stuck, read `roku-update-status.json` on Jupiter. `tv-check-denied` means a device query was blocked. `waiting-for-home` can mean an active session, player, input, screensaver or unrecognized Home response. The connector accepts the original Roku menu and the enrolled Hisense's exact Roku Dynamic Menu identity. A generic Home label is insufficient. `checking-idle` starts a fresh two-minute window, with checks about 30 seconds apart. `verifying` means to wait for inventory confirmation and avoid repeating the upload.

To pause, move the approved ZIP out of the connector directory when no upload is in progress. Keep the verification receipt. On an address change or login failure, verify the physical device and preserve the old protected profile privately before a new enrollment. Restore a prior channel only through an explicitly approved manual recovery. The automatic path never downgrades.

Offline checks from AI-Studio are `python -B tests/test_roku_release.py`, `python -B tests/test_roku_enrollment.py` and `python -B tests/test_tv_updates.py`. They use synthetic device and installer responses.

## Install the channel

Build with `python -B roku/build.py` from AI-Studio. Visit the verified Roku developer installer on your home network and sign in privately using the developer account. Check what is already installed. If another developer channel is present, stop and preserve it. Upload the intact ZIP only to an empty slot or as an approved update to Ava Display. Installation can interrupt the current TV program. See [Roku developer setup](https://developer.roku.com/dev/docs/developer-setup).

The ZIP contains the manifest at the root, native BrightScript, SceneGraph XML and two icons. A desktop build does not update the Vercel download. Check the exact version before installing.

## Use the remote

- Open **Ava Display** on the TV. On the laptop choose **Settings → Screens → TV above**. Disconnect any existing Windows TV session first.
- Leave the remote alone for automatic connection. If three words appear, compare them on both screens and approve an exact match on the laptop. A remembered TV can reconnect without a code. If paused, choose **Reconnect** on the laptop. **Back** exits the waiting screen.
- For manual pairing, press **OK** on the waiting screen. On the laptop choose **Use a code instead** or **Pair Roku TV**. The keypad is also available off the home network, on older servers and while the TV retries its connection. Completing pairing requires an internet connection.
- Select the eight digits with the arrow keys and **OK**. The last digit highlights **Pair**. Back or Replay deletes that digit and selects its key for a correction. **Back** with an empty keypad returns to automatic connection and keeps the saved ticket. Press **OK** on **Pair** to submit the code. Confirm the four matching digits privately on the laptop. The initial code expires in three minutes.
- Move a public reading view up and confirm on the laptop. The remote arrows page through longer views. Use one device for paging at a time because the laptop and remote keep separate page positions.
- After clearing a view, the TV goes dark. Press **OK** to check the idle connection or return to black. This never recalls old content. **Back** disconnects. For another manual session, use a fresh pairing code.

If the ticket expires or a Roku update clears the registry, compare a fresh phrase. If the laptop still remembers a previous TV identity, first verify the intended TV and use **Forget** on the laptop to remove the old connection.

## Checks

Validate `source/` and `components/` with BrighterScript. From AI-Studio, use `bsc --no-project --root-dir roku --create-package=false --copy-to-staging=false --deploy=false --validate=true`. Run the package builder, check every ZIP entry and confirm both XML components reference packaged scripts. Test installation, remote input, code matching, display receipts, clear, idle status and disconnect on the actual TV separately.

Run the following from AI-Studio with the test-only `brs` interpreter 0.45.0. Require the last line to be `PASS complete` and check for any `FAIL` line. The interpreter can exit normally on a failed assertion.

```
brs roku/components/DisplayProtocol.brs roku/components/DisplayLayout.brs roku/components/AvaDisplay.brs tests/test_roku.brs
```

The fixture exercises ticket rotation, the waiting screen, delayed offers, manual override, keypad entry, packet checks and scene callbacks using a simulated registry, nodes, delivery events and font measurements. It does not connect to a device, render real fonts, use developer credentials or test the network Task. Its timer check verifies that the offline screen allows the four-second retry delay, a 27-second request and two seconds of margin. The normal watchdog remains 29 seconds.
