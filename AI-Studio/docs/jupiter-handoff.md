# AI BOX · Resume on Jupiter

## Home display status

**Prepared locally · December 27, 2026 UTC.** [Remember a home screen](../README.md#remember-a-home-screen) is awaiting the owner's release decision. The installed connector, hosted app and TV still use the versions below. The new flow compares three words once on the signed-in home desktop. Later launches start blank, with a new sharing review. Manual pairing stays available. The updater login never grants display access.

All 86 local checks passed. Isolated tests covered simultaneous TV and tablet, owner and network checks, expiry, revocation and spoken confirmation. An additional local run connected the Node handlers to the Python broker with a temporary Windows-protected store. Both simulated displays reconnected blank after a broker restart. Unreviewed sharing was blocked and forgetting the TV preserved the tablet.

After authorization, check for active sessions or an upload, back up the two changed connector modules and the previous ZIP privately, verify a preview, update the connector and release the matching site. Stage only the verified production ZIP for the idle updater. Check the TV version and saved ticket across relaunches. Check the Samsung WebView's storage across Home launches. The owner should compare the words privately. Keep matching phrases out of screenshots.

**Live · December 27, 2026 UTC.** Studio serves `9f31c52` on the existing standalone project. Preview and production matched the 99 deployment files checked. All 82 local checks passed. The original connector restarted with no active displays. Its signed status read succeeded and all 16 installed modules matched the checkout. Run `python -B AI-Studio/tests/check_laptop.py --jupiter --live` from the repository root to check the files and the hosted ZIP. This check cannot verify an installation on a device.

**Quiet updates.** The [hosted clients](../README.md#quiet-updates) pick up the new code on their next normal load. The live assets refreshed exactly once in each browser test with a simulated session and release change for AI BOX, Home and External. Physical launch checks are still open. Retain the current Windows executable and Android launcher.

**Hisense automatic update verified.** The owner set Network access to Enabled. This allowed inventory and playback checks. The enrolled TV reports Roku Dynamic Menu for Home. Connector `e7bc3be` accepts that exact identity alongside the original menu, with the same idle, playback and session checks. All 56 related tests passed. The connector restarted without active displays. The web release stayed unchanged.

On December 27, 2026, Jupiter began observing idle Home at 20:15:24 UTC. At 20:17:28 UTC it recorded an automatic upgrade from 1.0.3 to 1.0.5. Independent TV inventory and the authenticated installer checksum confirmed the approved package. The staged ZIP matched the production download byte for byte. AVA was in the foreground and the signed relay reported TV available. No content was sent. Follow the [private release procedure](../roku/README.md#private-updates-on-jupiter) for future builds.

**Live signal check.** Two temporary zone signals sent from Jupiter through the deployed display endpoint appeared in an authenticated status read and expired. In a separate test, opening the hosted tablet Home page in an empty browser profile lit only Tablet in a desktop test window reading the live relay. Closing the page cleared the hint automatically. No test paired a physical display or sent a view. The physical laptop screenshot request could not reach the existing laptop chat from Jupiter. The desktop test images demonstrate those checks only.

**Next hardware check.** At the next normal launch of AI BOX on Olympian, check Jupiter, TV and Tablet. Use Home on the Samsung. Expect amber for a detected receiver before pairing and cyan after verifying. Keep any active session intact.

**Rollback.** The connector module saved before the Dynamic Menu change corresponds to `9f31c52`. The preceding web deployment and connector code were `9c26cb5`. Keep the rollback copies, deployment references, protected enrollment, receipt and working TV package outside Git. Check for active sessions and uploads before a rollback. A connector restart ends pairings. TV recovery is separate and requires explicit approval.

The live desktop reads both zones from the existing Jupiter connector. New sessions on the live version require manual pairing. A controller cannot adopt a session from another window. A status read does not extend either heartbeat. The [home network tag](../README.md#screens) filters availability hints. The prepared version also requires a home match on both ends for remembered connections. Refresh the tag privately after a public address change. Web-only sessions do not poll for displays.

For local verification run `python -B -X utf8 tests/test_screen_presence.py --local-voice` from AI-Studio with the existing offline speech runtime. Leave `STUDIO_TEST_SITE` unset. The test uses a local broker and simulated receivers. Optional `SCREENS_TEST_SHOTS` outputs code-free previews outside Git.

Before updating the connector, check the active listener, Startup shortcut, installed modules and rollback copy. A restart ends in-memory sessions. Check the signed relay after restarting and compare the existing Vercel release with the exact deployment inputs. Confirm the physical laptop and each receiver separately.

**December 27, 2026 · Working configuration.** The Windows laptop runs the frameless AI BOX controller. The tower runs the existing Jupiter connector. The owner confirmed two different public Market Radar items at the same time on the Samsung tablet and the Hisense Roku TV. The laptop showed an independent return button for each. Keep the working laptop app installed and its session open while developing on the tower.

## Where each part runs

| Location | Working version and role | What stays in place |
| --- | --- | --- |
| Windows laptop | [AI BOX 1.0.4](../electron/README.md) loads the [hosted Studio](https://jupiter-voice-studio.vercel.app/) and keeps the dock, microphone, typing and approvals. | The **AI BOX** shortcut points to `%LOCALAPPDATA%\Programs\AI BOX\1.0.4\AI BOX.exe`. The app has its own profile. Pulling source on Jupiter does not update it. |
| Jupiter tower | [Connector source](../bridge/) and [operation guide](../README.md#operation-and-recovery). | The existing Windows user runs the adapter from `%LOCALAPPDATA%\AI-Studio`. Keep its environment, grants, local models and Startup shortcut intact. |
| Samsung · right | [Ava Display 1.2 source](../android/README.md). **Home** receives views. **External** opens the full Studio web app. | The owner saw both modes. The signed laptop APK was verified. The tablet's installed build number and External sign-in still need independent verification. |
| Hisense · above | [Native AVA Display 1.0.5](../roku/README.md). Automatic installation, launch and availability verified. Transfer and return passed on 1.0.3. | Only the enrolled TV may receive staged idle updates. Windows Extend is optional. |

The laptop reaches Jupiter through the existing Studio service and outbound relay. Keep Jupiter awake, online and signed in under the Windows account running that connector. The laptop needs no additional connector, forwarded port, copied secret or direct desktop connection. **Studio online** means the page loaded. A successful display receipt checks the full path.

## First steps on the tower

From a phone, select the connected Jupiter computer and its project in [Codex Remote](https://developers.openai.com/blog/mastering-codex-remote-for-engineering). Confirm the host before inspecting the installed connector.

1. Confirm the machine and locate the existing `zionportal/jarvis_system` checkout. A deployed connector directory and a working copy of the website can be separate from Git. Keep local edits and the original `DOT/` application intact. Read the [task log](tasklog.md) before changing anything.
2. From the repository root, inspect the current branch and changes. Compare the fetch and push destinations to the intended repository without sharing embedded credentials. If the checkout is clean, on `main`, and the target is correct, fast-forward with `git pull --ff-only origin main`. If it diverged, review the commits and preserve both copies.

   ```powershell
   $env:COMPUTERNAME
   git rev-parse --show-toplevel
   git status --short --branch
   git log -1 --oneline
   git ls-remote origin refs/heads/main
   ```

   If a checkout is needed, use an unused directory and run these commands from its parent.

   ```powershell
   git clone --filter=blob:none --sparse https://github.com/zionportal/jarvis_system.git
   Set-Location -LiteralPath .\jarvis_system
   git sparse-checkout set AI-Studio
   ```

3. Check for the existing connector without printing command lines or secrets. The process count is a clue. A missing match can mean the launch path changed. Investigate before starting a second adapter.

   ```powershell
   $adapter = Join-Path $env:LOCALAPPDATA 'AI-Studio'
   $runtime = Join-Path $adapter '.venv\Scripts\pythonw.exe'
   Test-Path -LiteralPath (Join-Path $adapter 'jupiter.py')
   $matchesFound = @(Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" |
       Where-Object { $_.ExecutablePath -eq $runtime -and $_.CommandLine -match 'jupiter\.py' })
   "Matching connector processes = $($matchesFound.Count)"
   ```

4. Check the local source from the repo root. Use Python 3.9+ and Node.js 24 for these offline checks. They do not send content or start the connector.

   ```powershell
   python -B AI-Studio/tests/check_laptop.py --jupiter
   Push-Location -LiteralPath .\AI-Studio
   try {
       node tests/test_screen_intent.js
       node tests/test_screen_api.js
       python -B -X utf8 tests/test_screen_pair.py
       node --test electron/test/policy.test.cjs
   } finally {
       Pop-Location
   }
   ```

   The `--jupiter` option compares the checkout's Python modules with their installed files on disk. It does not inspect accounts, test connectivity or restart anything. Omit it away from the tower. Review differences individually. For deeper checks see the [desktop fixture](../electron/README.md#build-and-verification), [Android and touch tests](../android/README.md#verify-without-a-tablet) and [Roku checks](../roku/README.md#checks). The signed Android update requires the original private signing identity. Do not replace it or uninstall a working app.

## Jupiter verification · December 27, 2026 UTC

The tower checkout fast-forwarded from `de576bf` to `9705973`. One existing Startup connector was running. All 14 installed Python modules matched the checkout. Read-only checks succeeded across the three configured profiles and shared image storage. The running outbound relay returned the expected tablet command for synthesized “Move this right”. No screen received content during that probe. The connector, sign-ins, grants, installed apps and original DOT stayed in place.

For a repeatable offline check from `AI-Studio`, run `python -B -X utf8 tests/test_screens.py --local-voice` with the [test prerequisites](../README.md#checks). This feeds Windows speech through the regular microphone button and Jupiter's cached recognizer. The test compares both typed and spoken destination reviews, checks that approval comes before display, cancels a review and exercises confirm, return and clear. It uses simulated screens and cannot certify the laptop's physical microphone.

### Laptop and TV preview

From `AI-Studio`, run `python -B -X utf8 tests/test_screens.py --tv-only` to test the controller with just the extended TV receiver. Add `--local-voice` for synthetic speech. Leave `STUDIO_TEST_SITE` unset. Set `SCREENS_TEST_SHOTS` to a local output directory outside Git for the laptop, review prompt, extended TV, return control and restored laptop PNGs. This test uses sample Market Radar data, blocks standalone pairing and verifies the laptop keeps the view when a TV receipt goes missing.

These are browser previews. They cannot verify the physical laptop or native TV channel. Do not infer Roku layout from the Windows extended view. Keep the tablet and installed receivers untouched during this work.

## Previous web and device baseline

Before the home status release, the existing Vercel production alias served `6fbb022`, with no Git link. All 16 public web files matched that checkout. The hosted `ava-roku.zip` still matched [the older checkpoint](https://github.com/zionportal/jarvis_system/commit/de576bf4c5690fa38d6741540a46e63113d6de98) at **1.0.1**. The TV and local source were **1.0.3**. The strict live comparison caught the differences in `manifest`, `components/AvaDisplay.brs` and `components/DisplayLayout.brs`. This check compares downloads and source only.

Jupiter's ignored local ZIP was refreshed to **1.0.3** after verifying the previous bytes could be reproduced from `de576bf`. That local rebuild preceded the **1.0.5** web release.

Git carries source, build recipes and tests. Installers, APKs, ZIPs, credentials, account state and display grants stay outside the repository. For a separately approved web release, build the channel with `python -B roku/build.py` from `AI-Studio` and verify its contents before including it. The tested 1.0.3 package had ten files and 199,921 bytes. Its SHA-256 was `426c509789f15df842c552cade3fc2250fb4dae699e37e46a3b27cfea67f3f7b`. Publishing Git changes does not require changing the hosted app or restarting the connector.

## Current package and hardware checks

The **1.0.5** channel build contains ten files and 200,256 bytes. Its SHA-256 is `ef8120c0f223462d7da5f68e00ac55217e452abb446c0c042875d358cecf74ef`. The earlier 1.0.4 TV layout experiment remains separate. A downloaded package does not establish the installed version. Check the physical TV independently. The previously verified **1.0.3** channel can still be paired manually.

Keep the laptop as the controller. A restart clears Jupiter's in-memory display sessions. The connector allows up to eight hours per session, with earlier expiry on a lost heartbeat. If a receiver drops, use **Ctrl+Shift+D** on the laptop, select only that device and follow the [pairing instructions](laptop-handoff.md#use-the-current-setup). Never paste verification digits into a log.

On the laptop, compare **What's connected?** by microphone and keyboard with the lights. For a separate transfer test, use a public test view. Compare **Move this up** or **Move this right** with the typed route, review the destination and confirm only the chosen item. Keep sharing prompts enabled. The owner verified the text route and both displays on the earlier build. These checks can run with local speech and the existing deployment.
