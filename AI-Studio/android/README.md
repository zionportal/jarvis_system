# Ava Display for Android

Version 1.2 opens a two-button menu. The menu works offline. Both connections need internet access. The app supports Android 8 or newer and can coexist with the older Ava companion.

- **Home** turns a remembered tablet into a display for Jupiter even when AI BOX is closed on the laptop. **Connected to Jupiter** means there is a live receiver and no current content. Keep the app visible, Android System WebView current and the Jupiter connector online. Open AI BOX on the laptop when you want the desktop controls. Once Tablet says Ready there, Expand, Show and Move send directly.
- **External** opens the [full AI Studio web app](https://jupiter-voice-studio.vercel.app/) through Android’s browser or installed web app. Use the normal Studio sign-in if prompted. No display code or account data goes into the link. Return to Ava Display to choose again. The browser keeps its own session, so sign out of Studio separately on a shared tablet.

Use Android **Back** in Home to end the display session and return to these choices. If the keyboard is open, dismiss it first. Swiping in from an edge reveals hidden navigation controls. Returning from External leaves the menu open. The app never guesses a mode from the network.

## Hosted updates

**Home** checks for [hosted updates](../README.md#quiet-updates) through existing availability and listening replies. It can refresh a matching pair of display files while a remembered connection is blank and idle. The active reader remains in place if the session, revision, user activity or release changes during loading. Full page reloads wait until between sessions. This uses the same two permitted paths without a new Android permission. **External** uses the browser’s independent update checks.

If Home still shows the old plain **Next up** card, press Android **Back** and select **Home** in Ava Display once. Wait for **Tablet Ready** on the laptop and say or type **Expand** again with the campaign open. Recognition survives that step. The tablet starts blank and never restores a previously shared view on its own.

The local two-button menu and WebView permissions live in the signed APK. Continue to use the original signing identity for any new APK. This build does not request the power to install other packages.

## Reconnect in Home

Open Home. A remembered tablet registers with Jupiter without the laptop. A first-time match needs the signed-in desktop. When three words appear, compare them with the tablet light on the signed-in AI BOX laptop. Use **Words match** only if they agree. A remembered tablet reconnects to an empty session. The page keeps an expiring, revocable display ticket in IndexedDB when supported. If storage is blocked, choose **Connect once** or use a code. The signed APK and its storage, cookie and navigation restrictions are unchanged.

## Manual pairing in Home

The hosted code-entry page can signal that a tablet is waiting to pair. On the configured home network, look for amber on the desktop. This works without a new APK. The signal is independent of the viewer grant and stops on pairing, hiding or leaving. A browser on the display page can give the same hint. After disconnecting, re-enter Home to announce again. External mode leaves the tablet independent.

1. Open **Ava Display** on the tablet and tap **Home**. Leave the app visible. Only Home keeps the screen awake.
2. On the laptop open **Settings → Screens → Tablet to the right**. Choose **Pair tablet** or **Use a code instead**.
3. On the tablet tap **Use a code instead**, enter the eight digits within three minutes and tap the arrow. **Back to Home** leaves manual entry. Using the camera to scan the laptop QR opens the browser viewer instead.
4. Compare the four digits privately. Select **Numbers match** on the laptop only when they agree. Keep sharing review enabled.
5. Try a public Market Radar view. Pause rotation, type **Move this right** on the laptop, review the destination and confirm. Check the tablet and use **Bring back to laptop** to clear the tablet and restore the view.

After approval or **Bring back to laptop**, the display returns to idle. Home shows a small Jupiter indicator on an automatic connection. Tap the empty display to see **Connected · waiting for a view** or **Reconnecting…** for about three seconds. Tapping also reveals Disconnect. If startup stalls for 25 seconds, the app offers **Try again**. Switching apps, locking the tablet, losing connectivity or refreshing Studio may end the session. Reopen Home to reconnect a remembered tablet. Manual pairings need a fresh code. Home never needs an account password.

## Build locally

Use Python 3.9+, JDK 17, Android platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to the SDK. Set `AVA_DISPLAY_STORE` to a private PKCS12 file outside the checkout with alias `ava-display`. Supply its password through `AVA_DISPLAY_PASS` for the build process only. Run `python -B android/build.py` from AI-Studio. The script uses the local SDK, checks alignment and signature and reports the manifest for `android/build/Ava-Display.apk`.

For an update, retain the original signing identity and increment the manifest version. Confirm the Samsung model and package `app.aibox.display` before installation. Never uninstall an existing package to work around a signature mismatch. Do not commit keys, passwords, generated APKs or pairing details.

## Verify without a tablet

From AI-Studio, use JDK 17, Gradle 8.10.2 and the SDK above. The verification project compiles the same activity, manifest and resources. Its Android plugin, Robolectric and JUnit dependencies are only used by tests. The first run needs internet access to download them.

```
gradle -p android/verification --no-daemon --max-workers=1 testDebugUnitTest
python -B -X utf8 tests/test_tablet_roundtrip.py
python -B -X utf8 tests/test_tablet_external.py
```

The first command runs the Android activity with a simulated WebView on API 35. Open `android/verification/build/reports/tests/testDebugUnitTest/index.html` for results. The same reports folder contains the rendered `chooser-1280.png` and `chooser-800.png`. Tests cover both choices, the outgoing browser intent, returning to the menu, and fresh viewer sessions.

The two Python tests use Python 3.9+ with Playwright and Chromium installed. Home exercises the viewer, status check, link code and in-memory broker through pairing, both orientations, tower-only projection, attaching a desktop later, receipts, clearing, a dropped reply, reconnecting, resending and disconnecting. External checks touch navigation in Market Radar and Screens in both orientations. Both use synthetic sessions and intercepted requests. Verify the installed version, physical display and real browser sign-in separately on the Samsung.
