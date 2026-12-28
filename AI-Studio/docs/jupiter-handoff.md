# AI BOX · Resume on Jupiter

## Home display status

**Tablet-only review · December 28, 2026 UTC.** David is using the TV for Xbox. Keep TV and laptop out of all visual adjustments until he changes that instruction. No group display call or auto-launch. Release `71690d19` changes just two hosted reader assets. Follow the [Samsung Agenda comparison](../README.md#resting-displays). Samsung acknowledged the sample at 21:27 UTC. Visual approval is still open. Its 24-second rotation shows one third on the right, one third on the left and a full-width list. It uses the existing five-minute tablet lease. Revert this reader change with the complete `b63b4ff9` deployment. No connector restart is needed for the layout alone.

**Events display review · December 28, 2026 UTC.** Studio `b63b4ff9` adds a shared 24-second A–D rotation, AVA Display 1.0.11 and a [read-only Jupiter review viewer](../README.md#resting-displays). Use the installed connector’s Python from its folder. `tablet.py screen-context` reports present state. `tablet.py review-context` provides recent fixed sample measurements. `events-status` confirms delivery of the initial frame only. Use `preview-events` once on a clear, visible, signed-in desk with two ready remembered receivers. Respect use of the TV and limit reviews to Samsung when requested.

For rollback of the earlier group release, the prior Studio deployment and five installed connector modules match `f37fcb27`. Use the saved rollback copies in the private release workspace. Restart only when idle. Check the receiver validator for compatibility with any staged ZIP before reverting. An installed Roku cannot be downgraded by the idle updater. Keep the previous artwork and package records for comparison.

**Events and Calendar · December 28, 2026 UTC.** Release `2d7d2a86` added a review of three layouts. David confirmed the sample appeared on Samsung. The signed projection expired and the tablet returned to ready. Only the two receiver presentation assets changed. Restore the complete `d1be8da5` deployment to undo this release. The [resting source inventory and database design](resting-sources.md) are local preparation only.

**Personality · December 28, 2026 UTC.** The [desktop and workspace update](../README.md#ava-personality-and-local-time) is live at `d1be8da5`. Production matched all 104 inputs and 17 installed Jupiter modules matched the checkout. The installed connector, native clients and approvals stayed in place. To roll back only this release, restore the complete previous Studio deployment `25e9b31`. No database change is needed.

Quick commands still use the local speech recognizer. Live conversation in Studio uses a direct Gemini Live connection. The separate DOT voice worker uses LiveKit. Only the initial session options and current checkbox can allow Jupiter reads. The clock tool cannot enable them. The account settings apply to this device profile. The desktop remains quiet on launch.

**Resting Displays · December 28, 2026 UTC.** The [Home update](../README.md#resting-displays) is live on Studio at `25e9b31`. The installed Jupiter connector remains at `219a93c`. This web release changes no server routes, native packages or remembered approvals. A resting tablet is still available to the signed launch. The first shared frame replaces its local cards, and a confirmed clear starts a new idle delay.

**Verification and recovery.** Production matched the 102-file release. Browser tests exercised the hosted files with simulated screens. The existing Olympian session was left open. Check the physical cards after the next full Home load. To roll back only this change, restore the saved Studio deployment for `219a93c` as a unit. Keep the connector and native apps in place. The earlier recovery notes below apply to their respective releases.

**Open Roy from Jupiter.** Keep AI BOX visible and signed in on Olympian with a clear desk. From the [installed connector directory](../README.md#open-roy-boyd-law-from-jupiter), run `.\.venv\Scripts\python.exe -B tablet.py roy-status`. For the laptop and Samsung alone, append `--tablet-only` to both status and launch commands. With no flag the desk requires both remembered Home screens. Do not substitute one scope for the other.

When the requested desk is **ready**, run `.\.venv\Scripts\python.exe -B tablet.py expand-roy` once with the same flag. Check **roy-status** for **synced**. The counter only reflects changes acknowledged by the chosen displays. Respect an active editor or ongoing share. Check the [failure status](../README.md#open-roy-boyd-law-from-jupiter) before retrying. Use the separate controller for window and Market Radar commands. A status check only reads the local broker.

**Verification · December 28, 2026.** The signed launch in `219a93c` opened Roy Boyd Law from the main screen on Olympian. Samsung Home acknowledged the plan at 06:57:55 UTC and the signed tablet-only result was **synced**. The three-screen request was unavailable and no TV action was sent. The live session was still synced at 06:59:51 UTC with zero keyword changes. Voice and typed navigation passed in the local tests. Physical navigation remains unverified. Leave playback alone. When the owner returns the Roku to AVA and both displays are clear, verify a fresh three-screen launch and matching keyword changes.

**Maintenance.** For a coordinated update with the desk idle and both screens empty, set `AVA_DESK_REFRESH_ONCE=1` just in the launch environment of the existing connector on its approved restart. Remove the temporary setting immediately. This lets both readers join Jupiter while holding their desktop reconnect offers for 105 seconds. The desktop still enforces all existing update guards including the 15-minute interval between refreshes. Never restart during active work. Ordinary startups resume right away.

**Recovery for the signed launch in `219a93c`.** Its preceding deployment is `bb9490e`. Restore that deployment and the matching saved `screen_pair.py` from the release backup together if necessary. Recheck the Home links without touching saved matches.

**Jupiter Home displays · December 28, 2026, 02:18 UTC.** Studio release `f864c86` and Jupiter connector `d11ec43` let a remembered Roku and Samsung join independently while AI BOX is closed. Open **AVA Display** on the TV and **Ava Display → Home** on the tablet. Both need the Home network, an unexpired match, the running Jupiter connector and the existing internet relay. Each starts empty. The laptop retains the only dock and editor.

In the installed connector directory, use `.\.venv\Scripts\python.exe -B tablet.py status --tv` for Roku and omit `--tv` for Samsung. A fresh **ready** with controller **jupiter** verifies that screen can receive a view while the laptop is closed. **desktop** identifies an attached desk. Status checks do not refresh the connection. See [local projection](../README.md#project-from-jupiter-with-the-laptop-closed) for the 15-second identification card and explicit, time-limited views. The console uses the existing protected credentials and loopback listener. Never overwrite a busy screen. Leave the receiving app to disconnect.

**Hardware verification.** The owner saw the Samsung radar and planet at 02:04 UTC. At 02:17 UTC, after the connector restart with Olympian closed, both devices acknowledged empty views under Jupiter. The Roku acknowledged a TV-only test at 02:17:44 and was clear by 02:18:01. Samsung stayed ready. The owner confirmed the TV readout and reopened AI BOX. Both displays reported **ready** with the **desktop** controller at 02:18:34. The saved matches survived both restarts. No client content was projected during these tests.

**Signed checks.** The first laptop handoff took several minutes. With the updated Roku connector both screens remained ready on the desktop at 02:20 UTC. A separate caller without that desktop session saw both in use. Roku 1.0.8 was in the foreground and excluded from idle updates. Both preview and production matched the 99 hosted release files on verification. The initial alias check saw an old stamp. Rechecking the same deployment succeeded. All 17 installed connector modules and the packaged Roku files matched the checkout.

**Recovery.** If needed, restore `bridge/jupiter.py`, `bridge/screen_pair.py` and `bridge/tablet.py` from `f864c86` to the installed connector with displays idle, then restart its existing Startup launcher. This retains standalone Samsung support. A full return to the earlier release uses Studio `681fc63` and the two original connector modules at `1c215f1` without the new console. Preserve the saved matches, account stores and app installations in either case.

**Samsung campaign display · December 28, 2026, 00:20 UTC.** Release `681fc63` is live on the existing Studio site. The active keyword heads a two-panel view with a bridge illustration, the next saved item and a production timeline. The tablet also handles completed, empty and multi-item plans. The laptop keeps the only dock. Long campaign names give way to the full selected keyword.

A fast remembered reconnect could skip a waiting-page update. While an automatic link is blank, the new receiver can replace the matching display stylesheet and script together after two consistent release signals and a quiet minute. It keeps the same session. A touch, new frame, changed revision, changed connection or mismatched assets cancels the switch. Full page refreshes still wait until between sessions. For a tablet already running an earlier page, use **Back → Home** once and expand again after **Tablet Ready**.

Verification included 92 local checks, offline speech with synthetic audio, 42 layout checks at 21 viewport sizes and all 20 saved project terms with a test draft and 40 simulated delivery receipts. Preview and production matched all 99 inputs. Browser checks loaded the hosted receiver files with their real security and caching headers, intercepted the display API and confirmed a reader swap, the draft and a clear without navigation. No changes to real campaign data, device trust, the connector or native packages. The rollback deployment is `c53d671`.

The first production response still had the previous release stamp. A second read verified the same deployment and all five Home files with `no-store`. Both hosted replays used fourteen verified web assets and a local broker. A QR handover test now checks the order in which the app makes both calls separately from their network arrival order. Jupiter ignores a late leave from an earlier viewer.

**Hardware checkpoint · 00:21 UTC.** The signed presence check found the remembered tablet attached to a controller, with the remembered TV at the Roku menu. Presence verifies the connection. The content on the physical display needs a separate check. The owner reported the older plain card before release. Confirm the bridge, Production rail and **Next keyword** on Samsung. No new pairing is expected.

**Direct Home sharing · December 27, 2026, 23:42 UTC.** In `c53d671`, the owner’s explicit **Expand**, **Show** or **Move** command authorizes the transfer to the specified remembered Home displays that are Ready when the request starts. These screens start blank after reconnecting. A new or changed link waits for a fresh instruction. First trust still requires a private word match. Temporary and mixed connections retain review. Manual sessions keep their existing controls.

The previous deployment used `c53d671`. The prior releases are `22e6589` for sync with review and `6603d4e` for the original snapshots. Each release initially returned the preceding stamp. Rechecking the same deployment verified the live stamp, API denials, UI files and unchanged Roku package. Both rollback references are preserved. All 16 installed connector modules matched. No connector restart, pairing change or native app update was needed.

The laptop coalesces changes for 180 ms. The same open campaign can refresh its approved summary on each original link independently. A changed selection during a slow send replaces intermediate work with the latest state. Automatic updates never grant a new receiver access. Closing or changing the campaign clears only its own views. **Stop syncing** keeps the laptop board.

**Device check.** Jupiter confirmed both stored matches, the Samsung link in use by a controller and AVA Display 1.0.8 installed on the Hisense. The TV was playing another app and was left alone. The owner reported only Tablet Ready on the earlier build. Verify live keyword changes on the physical screens when available.

Run `python -B tests/test_campaign_sync.py --local-voice` from AI-Studio for the offline desktop test. Windows speech and local recognition matched text for **Next keyword**, **Select keyword two**, **Set status to ready** and **Save changes** using synthetic data. The first real microphone test still belongs on Olympian. Run `node docs/holohands/focus-input.test.cjs` to test the [standalone focus lab](holohands/index.html). It uses simulated landmarks and never contacts a display.

**Earlier expansion · December 27, 2026, 22:47 UTC.** The owner confirmed the campaign across all three displays. A later photo showed the saved item in the older Next up layout on Samsung. Placement was verified. The tablet bridge was unverified in that test.

**TV installed · December 27, 2026, 22:43:48 UTC.** Playback blocked the first eligibility check. After the owner put the Hisense on Home, the existing updater observed the idle interval and installed AVA Display 1.0.8. Confirmed the enrolled device, on-disk receipt, developer app version, authenticated installer's package checksum and AVA in the foreground. Both saved records remained intact.

**Campaign layouts · December 27, 2026, 22:42 UTC.** Release `6603d4e` is live on the same standalone Studio project. The first production check still returned the old release stamp. A fresh check verified the production alias, all 99 source entries, both API stamps, anonymous access denials, client files and the exact previewed ZIP. No second deployment was needed. The preview and production clients each passed 14 display receipts with a simulated owner and a local broker. These tests check the distributed layout without reading an owner session.

Jupiter now loads the reviewed comparisons with the saved campaign report. The existing connector was restarted after updating `search_console.py` and `roku_package.py`. All 16 installed modules match. Both protected receiver records survived. A read-only test supplied the installed connector's cached Brunswick report to the project filter and exercised each of 20 selections with isolated test content. It preserved two conflicting readings and showed only reviewed competitors ahead for that term. No new provider requests, rank estimates or campaign writes. Only the signed-in laptop can supply current saved content and approve a share.

**Recovery.** The previous site is `4a2cba2`. Jupiter holds its release reference, the prior TV package and the two replaced modules in the private release workspace under `quiet-updates/hud-rollback-2d26f8bc`. The idle updater will not downgrade the TV. Preserve the existing match and developer slot. The previous client uses the same frame protocol. Older campaign snapshots use the text reader.

**Physical three-screen check passed · December 27, 2026, 21:45 UTC.** AVA returned to the foreground on the Hisense at 21:44 and both saved positions were active on the signed relay. The owner confirmed the requested campaign was visible on all three physical screens, with the dock only on Olympian. The owner verified content placement. Jupiter checked connection metadata only. The Windows desktop shortcut upgrade remains separate from the verified in-app Laptop icon.

**Hardware notes · December 27, 2026.** At 21:41 UTC the owner saw the new Laptop symbol and both Ready indicators on Olympian. At 21:43 UTC the Hisense was showing its screensaver. Jupiter saw the TV position go offline while both saved bindings and the active tablet remained intact. If the TV light drops, check the foreground app before pairing or troubleshooting the relay. Returning to AVA restores a blank connection. Review and share again. Leave the TV's power and screensaver settings alone.

**Live · December 27, 2026, 21:40 UTC.** [Campaign expansion](../README.md#expand-a-campaign-across-screens) shipped in `4a2cba2` to the existing Studio site. The owner controls sharing from the signed-in Electron desktop. A campaign stays editable there. Only the reviewed TV ranking summary and tablet work plan travel to the receivers. They use the existing campaign frame format. No broker restart, database changes, receiver installation or automatic transfer on reconnect.

The preview and production had the same 99 inputs. Nine browser assets changed from `df5f30e`, the rollback deployment. The release checks included 90 local suites and source checks, targeted reruns after polishing, local Windows speech through Jupiter transcription and a synthetic two-display round trip using each published client. The two remembered positions were occupied on the signed relay at 21:40 UTC. This alone cannot confirm what is on a physical display. Keep pairing material and client information out of screenshots.

**Physical reconnect passed · December 27, 2026, 21:12 UTC.** The owner confirmed both lights returned to Ready in AI BOX on Olympian without another word match or code. Jupiter observed the Samsung return from Android Home with the existing tablet binding. The TV went offline at Roku Home, entered the idle check at 21:09:13 UTC and installed AVA Display 1.0.7 at 21:11:17 UTC. Independent TV inventory, the authenticated installer checksum, staged bytes and hosted ZIP agreed. AVA launched automatically. Both positions were active by 21:11:38 UTC and again at 21:12:25 UTC. The protected store's last write was the original TV match at 21:03:13 UTC. There was no fresh enrollment. Keep these sessions intact. Physical evidence came from the TV, the signed relay and the owner on Olympian. Test screenshots are from isolated sessions on Jupiter.

**Live · December 27, 2026, 21:08 UTC.** The existing Studio project serves `df5f30e`. Its 16 connector modules match the running Jupiter release `b8e46b3`. [Remember a home screen](../README.md#remember-a-home-screen) compares three words on the signed-in home desktop once per receiver. Future sessions start blank and require a new sharing review. Manual pairing stays available. The updater login never grants display access.

**Code-free startup.** The owner reported a confusing code prompt while the receivers were connecting. TV 1.0.7 and tablet Home now wait for the laptop by default. For manual pairing press **OK** on the Roku waiting screen or **Use a code instead** on the Samsung. An approved, blank tablet retries a transient relay failure once and rejects any view during that recovery. Keep the laptop app visible. If a connection was paused on the desk, click **Reconnect** for that one screen.

The follow-up passed 20 focused local checks, BrighterScript validation, 81 Roku assertions and seven simulated Task scenarios. Preview and production matched the 99 inputs. A first production probe returned a different release stamp. The alias passed revalidation before the TV build was staged. Production client tests with a synthetic desk and tablet verified the optional keypad, blank return, manual input, blocked storage, QR priority and interrupted connection handling. No second connector restart was needed.

All 86 local checks passed. Isolated tests covered simultaneous TV and tablet, owner and network checks, expiry, revocation and spoken confirmation. An additional local run connected the Node handlers to the Python broker with a temporary Windows-protected store. Both simulated displays reconnected blank after a broker restart. Unreviewed sharing was blocked and forgetting the TV preserved the tablet.

Preview and production matched all 99 inputs, the deployment stamp, function routes, production clients and ZIP. Jupiter restarted with both receivers offline and no update in progress. All 16 installed modules matched the release and the signed relay responded. The live display assets also passed the desktop and tablet tests using simulated receivers and an isolated broker. The native Windows and Android shells did not change.

**Physical checkpoint.** The updater deferred during playback and a manual session. At 20:57:03 UTC Jupiter began its idle Home check. The 1.0.6 installation completed at 20:59:08 UTC. Independent inventory, foreground application, authenticated installer checksum, staged ZIP and public download agreed. The owner confirmed the TV words privately on Olympian. The tablet went offline and returned with its saved record unchanged. The owner reported a blank tablet. At 21:03:55 UTC both positions were remembered and occupied. No private work was sent in this test. Run `python -B AI-Studio/tests/check_laptop.py --jupiter --live` from the repository root to check the files and hosted ZIP. This does not test physical installations.

**Quiet updates.** The [hosted clients](../README.md#quiet-updates) pick up the new code on their next normal load. The live assets refreshed exactly once in each browser test with a simulated session and release change for AI BOX, Home and External. Retain the current Windows executable and Android launcher. Reopening Home on the physical Samsung reached the remembered-device waiting screen. On December 27 Jupiter saw the saved tablet return offer at 21:10:13 UTC and a new session at 21:10:26 UTC. The store had not changed since the TV's first match.

**Earlier Hisense automatic update verified.** The owner set Network access to Enabled. This allowed inventory and playback checks. The enrolled TV reports Roku Dynamic Menu for Home. Connector `e7bc3be` accepts that exact identity alongside the original menu, with the same idle, playback and session checks. All 56 related tests passed. The connector restarted without active displays. The web release stayed unchanged.

On December 27, 2026, Jupiter began observing idle Home at 20:15:24 UTC. At 20:17:28 UTC it recorded an automatic upgrade from 1.0.3 to 1.0.5. Independent TV inventory and the authenticated installer checksum confirmed the approved package. The staged ZIP matched the production download byte for byte. AVA was in the foreground and the signed relay reported TV available. No content was sent. Follow the [private release procedure](../roku/README.md#private-updates-on-jupiter) for future builds.

**Live signal check.** Two temporary zone signals sent from Jupiter through the deployed display endpoint appeared in an authenticated status read and expired. In a separate test, opening the hosted tablet Home page in an empty browser profile lit only Tablet in a desktop test window reading the live relay. Closing the page cleared the hint automatically. No test paired a physical display or sent a view. The physical laptop screenshot request could not reach the existing laptop chat from Jupiter. The desktop test images demonstrate those checks only.

**Hardware check.** In the [Olympian app](laptop-handoff.md) verify each receiver privately once. Leave the desktop visible and close and reopen each receiver in turn without using Disconnect. Confirm its light goes back to Ready with a blank screen, with no new code or approval. Allow a minute or more if the previous session did not close cleanly. A saved record or waiting signal alone does not prove reconnection. Keep matching phrases, display tickets and personal content out of screenshots and logs.

**Rollback.** The previous web build `b8e46b3` and 1.0.6 archive are preserved. Restoring that site does not require a connector restart. The earlier release backup contains both prior connector modules from `09034ad`, the web deployment reference for `9f31c52` and the verified 1.0.5 ZIP. Keep these, protected enrollment, remembered screen store and update receipt outside Git. Check for active sessions and uploads before rolling back. A restart ends current sessions. TV recovery is separate and requires explicit approval.

The desktop reads both zones from the existing Jupiter connector. A controller cannot adopt a session from another window. A status read does not extend either heartbeat. The [home network tag](../README.md#screens) filters availability hints and is required on both ends for remembered connections. Refresh the tag privately after a public address change. Web-only sessions do not poll for displays.

For local verification run `python -B -X utf8 tests/test_screen_presence.py --local-voice` from AI-Studio with the existing offline speech runtime. Leave `STUDIO_TEST_SITE` unset. The test uses a local broker and simulated receivers. Optional `SCREENS_TEST_SHOTS` outputs code-free previews outside Git.

Before updating the connector, check the active listener, Startup shortcut, installed modules and rollback copy. A restart ends in-memory sessions. Check the signed relay after restarting and compare the existing Vercel release with the exact deployment inputs. Confirm the physical laptop and each receiver separately.

**December 27, 2026 · Working configuration.** The Windows laptop runs the frameless AI BOX controller. The tower runs the existing Jupiter connector. The owner confirmed two different public Market Radar items at the same time on the Samsung tablet and the Hisense Roku TV. The laptop showed an independent return button for each. Keep the working laptop app installed and its session open while developing on the tower.

## Where each part runs

| Location | Working version and role | What stays in place |
| --- | --- | --- |
| Windows laptop | [AI BOX 1.0.4](../electron/README.md) loads the [hosted Studio](https://jupiter-voice-studio.vercel.app/) and keeps the dock, microphone, typing and approvals. | The **AI BOX** shortcut points to `%LOCALAPPDATA%\Programs\AI BOX\1.0.4\AI BOX.exe`. The app has its own profile. Pulling source on Jupiter does not update it. |
| Jupiter tower | [Connector source](../bridge/) and [operation guide](../README.md#operation-and-recovery). | The existing Windows user runs the adapter from `%LOCALAPPDATA%\AI-Studio`. Keep its environment, grants, local models and Startup shortcut intact. |
| Samsung · right | [Ava Display 1.2 source](../android/README.md). **Home** connects to Jupiter even with Olympian closed. **External** opens the full Studio web app. | The owner saw both modes. The tablet's installed build number and External sign-in were not part of the reconnect test. |
| Hisense · above | [Native AVA Display 1.0.11](../roku/README.md). The TV checks in with Jupiter independently of the laptop. The TV needs an explicit command after a reconnect. | Only the enrolled TV may receive staged idle updates. Windows Extend is optional. |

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

The **1.0.11** channel ZIP contains 13 files and 893,691 bytes. Its SHA-256 is `70b1f0131ec39f682f1a19617fb868a75900c67d1912cb35e33bdda0167189b7`. The two new images are the wide and tall bridge views. The **1.0.10** backup has 11 files and SHA-256 `940dedd7d57d44605f42439f63d2ad2a5fb115766a8347b1d9419335718d2616`. A downloaded package alone does not establish the installed version. Check the enrolled app inventory, updater receipt and installer checksum.

Keep the laptop as the controller. A restart clears Jupiter's in-memory display sessions. The connector allows up to eight hours per session, with earlier expiry on a lost heartbeat. If a receiver drops, bring its app to the foreground and allow the remembered connection to return first. Use **Ctrl+Shift+D** on the laptop to inspect the device, then follow the [pairing instructions](laptop-handoff.md#use-the-current-setup) only if the saved match cannot be restored. Never paste verification digits into a log.

On the laptop, compare **What's connected?** by microphone and keyboard with the lights. For a separate transfer test, use a public test view. Compare **Move this up** or **Move this right** with the typed route. A remembered Home screen should receive the selected view directly. Use a one-visit connection to test the review separately. The owner verified the text route and both displays on the earlier build. These checks can run with local speech and the existing deployment.
