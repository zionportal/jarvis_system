# Ava Display on Roku

Version 1.0.5 adds a waiting signal for AI BOX. A separate task reports only the TV zone while the keypad is visible, at most every 20 seconds. Pairing and exit stop it. The laptop may show amber on the configured home network. Cyan still requires verification and a receipt. Older channels can continue to pair normally. An app update requires a separate approved installation.

Use the native channel for TV above when the laptop should stay independent of Windows casting. Keep the laptop controller and its Jupiter connection online. No Google or Studio password belongs on this TV.

## Install the channel

Build with `python -B roku/build.py` from AI-Studio. Visit the verified Roku developer installer on your home network and sign in privately using the developer account. Check what is already installed. If another developer channel is present, stop and preserve it. Upload the intact ZIP only to an empty slot or as an approved update to Ava Display. Installation can interrupt the current TV program. See [Roku developer setup](https://developer.roku.com/dev/docs/developer-setup).

The ZIP contains the manifest at the root, native BrightScript, SceneGraph XML and two icons. A desktop build does not update the Vercel download. Check the exact version before installing.

## Use the remote

- Open **Ava Display** on the TV. On the laptop choose **Settings → Screens → TV above → Pair Roku TV**. Disconnect any existing Windows TV session first.
- Select the eight digits with the arrow keys and **OK**. The last digit highlights **Pair**. Back or Replay deletes that digit and selects its key for a correction. Back exits when the field is empty. Press **OK** on **Pair**. Confirm the four matching digits privately on the laptop. The initial code expires in three minutes.
- Move a public reading view up and confirm on the laptop. The remote arrows page through longer views. Use one device for paging at a time because the laptop and remote keep separate page positions.
- After clearing a view, the TV goes dark. Press **OK** to check the idle connection or return to black. This never recalls old content. **Back** disconnects. After a disconnect use a fresh pairing code.

## Checks

Validate `source/` and `components/` with BrighterScript. From AI-Studio, use `bsc --no-project --root-dir roku --create-package=false --copy-to-staging=false --deploy=false --validate=true`. Run the package builder, check every ZIP entry and confirm both XML components reference packaged scripts. Test installation, remote input, code matching, display receipts, clear, idle status and disconnect on the actual TV separately.

Run the following from AI-Studio with the test-only `brs` interpreter 0.45.0. Require the last line to be `PASS complete` and check for any `FAIL` line. The interpreter can exit normally on a failed assertion.

```
brs roku/components/DisplayProtocol.brs roku/components/DisplayLayout.brs roku/components/AvaDisplay.brs tests/test_roku.brs
```

The fixture exercises the real keypad, packet checks and scene callbacks using simulated nodes, delivery events and font measurements. It does not connect to a device, render real fonts, use developer credentials or test the network Task. Its timer check verifies that the offline screen allows the four-second retry delay, a 27-second request and two seconds of margin. The normal watchdog remains 29 seconds.
