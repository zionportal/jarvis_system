sub init()
    m.top.backgroundUri = ""
    m.top.backgroundColor = "0x041424FF"
    m.canvas = m.top.findNode("canvas")
    hold = m.top.findNode("displayHold")
    if hold <> invalid and hold.hasField("disableScreenSaver") then m.displayHold = hold
    m.trim = m.top.findNode("trim")
    m.body = m.top.findNode("body")
    m.display = m.top.findNode("displayFont").font
    m.title = m.top.findNode("titleFont").font
    m.strong = m.top.findNode("strongFont").font
    m.normal = m.top.findNode("bodyFont").font
    m.meta = m.top.findNode("metaFont").font
    m.ice = "0x80F7FFFF"
    m.paper = "0xF1FBFFFF"
    m.muted = "0xB4D3E7FF"
    m.amber = "0xFFDA9FFF"
    m.rule = "0x285A72FF"
    m.watchdog = m.top.findNode("watchdog")
    m.watchdog.observeField("fire", "onDeadline")
    m.settled = m.top.findNode("settled")
    m.settled.observeField("fire", "onSettled")
    m.exitLimit = m.top.findNode("exitLimit")
    m.exitLimit.observeField("fire", "finishExit")
    m.hintTask = invalid
    m.hintInterval = m.top.findNode("hintInterval")
    m.hintInterval.observeField("fire", "onHintInterval")
    m.eventTimer = m.top.findNode("eventCycle")
    m.eventTimer.observeField("fire", "onEventCycle")
    m.cooling = false
    m.worker = invalid
    drawTrim()
    openHome("")
    m.top.setFocus(true)
end sub

' The design review is local to its exact sample. No cycling action changes
' a frame, page revision, acknowledgment, display hold or transport watchdog.
sub stopEventCycle()
    if m.eventTimer <> invalid then m.eventTimer.control = "stop"
    if m.worker <> invalid then m.worker.sampleSlot = 0
    m.eventClock = invalid
end sub

' Keep a single monotonic start for all four views. Holding one view
' suspends that device until Resume catches up to the shared phase.
sub startReviewClock(stamp as dynamic)
    if type(stamp) <> "roArray" then return
    if stamp.count() <> 2 then return
    for each part in stamp
        kind = type(part)
        if kind <> "Integer" and kind <> "roInt" and kind <> "roInteger" then return
        if part < 0 then return
    end for
    if stamp[1] > 330000 then return
    m.reviewOffset = stamp[1]
    date = createObject("roDateTime")
    diff = date.asSeconds() - stamp[0]
    if diff >= 0 and diff <= 332
        age = diff * 1000 + date.getMilliseconds()
        if abs(age - stamp[1]) <= 1500 then m.reviewOffset = age
    end if
    m.reviewElapsed = createObject("roTimespan")
    m.reviewElapsed.mark()
end sub

sub alignReview()
    if m.reviewElapsed = invalid or m.eventReview.held then return
    age = m.reviewOffset + m.reviewElapsed.totalMilliseconds()
    m.eventReview.index = int(age / 24000) mod 4
    m.reviewDelay = 24000 - (age mod 24000)
end sub

sub refreshEventReview()
    stopEventCycle()
    if m.mode <> "show" or m.page <> 0 or m.eventReview = invalid then return
    m.reviewDelay = 24000
    alignReview()
    drawEventsSample(m.eventReview.frame)
    if m.worker <> invalid and m.reviewElapsed <> invalid
        slot = m.eventReview.index + 1
        if m.eventReview.held then slot = slot + 4
        m.worker.sampleSlot = slot
    end if
    if not m.eventReview.held
        m.eventClock = createObject("roTimespan")
        m.eventClock.mark()
        ' Poster loading and drawing time must not accumulate between ticks.
        if m.reviewElapsed <> invalid
            span = m.reviewOffset + m.reviewElapsed.totalMilliseconds()
            leftMs = 24000 - (span mod 24000)
            if int(span / 24000) mod 4 <> m.eventReview.index then leftMs = 1
            m.reviewDelay = leftMs
        end if
        m.eventTimer.duration = m.reviewDelay / 1000.0
        m.eventTimer.control = "start"
    end if
end sub

sub onEventCycle()
    if m.worker = invalid or m.eventClock = invalid or m.eventReview = invalid then return
    if m.mode <> "show" or m.page <> 0 or m.eventReview.held then return
    ' An old timer callback can arrive just after a new sample or resume.
    remaining = m.reviewDelay - m.eventClock.totalMilliseconds()
    if remaining > 0
        m.eventTimer.control = "stop"
        m.eventTimer.duration = remaining / 1000.0
        m.eventTimer.control = "start"
        return
    end if
    m.eventReview.index = (m.eventReview.index + 1) mod 4
    refreshEventReview()
end sub

sub openHome(reason as string)
    resetView("home", "STANDBY")
    drawHome(reason)
    hintAvailable()
end sub

sub openKeypad(reason as string)
    ' Manual pairing owns the screen until Back, even before the first digit.
    if m.hintTask <> invalid then m.hintTask.closing = true
    resetView("entry", "MANUAL PAIRING")
    m.keyIndex = 4
    drawKeypad()
    if reason = "code"
        m.entryNote.text = "Code expired or incorrect. Try a fresh code."
    else if reason = "offline"
        m.entryNote.text = "Connection lost. Check Wi-Fi and pair again."
    else if reason = "expired"
        m.entryNote.text = "Pairing ended. Request a new code on the laptop."
    else if reason = "busy"
        m.entryNote.text = "Too many attempts. Wait before pairing again."
    end if
    updateKeypad()
end sub

' Returning from manual pairing must not shorten the 20-second interval.
sub hintAvailable()
    if m.cooling or m.mode <> "home" or m.worker <> invalid or not m.canvas.visible then return
    if m.hintTask = invalid
        m.hintTask = createObject("roSGNode", "DisplayLink")
        m.hintTask.functionName = "sendAvailability"
        m.hintTask.observeField("offer", "onOffer")
    end if
    m.cooling = true
    m.hintTask.closing = false
    m.hintTask.control = "RUN"
    m.hintInterval.control = "start"
end sub

sub onOffer(event as object)
    if m.hintTask = invalid or m.mode <> "home" or m.worker <> invalid then return
    if m.hintTask.closing or not m.canvas.visible then return
    offer = event.getData()
    if offer.state = "connect"
        m.worker = m.hintTask
        m.hintTask = invalid
        m.worker.unobserveField("offer")
        m.worker.observeField("delivery", "onDelivery")
        resetView("joining", "CONNECTING")
        drawStandby("Connecting this TV", "Keep the laptop open while AVA connects.", "")
        m.watchdog.duration = 29
        m.watchdog.control = "start"
        m.worker.accepted = 0
    else if offer.state = "match"
        homePrompt("match", offer.phrase)
    else
        homePrompt(offer.state, "")
    end if
end sub

sub onHintInterval()
    m.cooling = false
    hintAvailable()
end sub

sub pairNow()
    if len(m.pinText) <> 8
        m.entryNote.text = "Enter all eight digits first."
        return
    end if
    m.worker = createObject("roSGNode", "DisplayLink")
    m.worker.observeField("delivery", "onDelivery")
    m.worker.pin = m.pinText
    m.pinText = ""
    resetView("pairing", "PAIRING")
    drawStandby("Checking the code", "Keep the laptop open while AVA connects.", "")
    m.watchdog.duration = 29
    m.watchdog.control = "start"
    m.worker.control = "RUN"
end sub

sub onDelivery(event as object)
    data = event.getData()
    if m.mode = "leaving"
        if data.state = "closed" then finishExit()
        return
    end if
    if m.worker = invalid then return
    m.watchdog.control = "stop"
    if data.state = "closed"
        linkEnded(data.reason)
        return
    end if
    ' On an interrupted link the Task waits up to 4s before its next 27s request.
    ' Keep the ordinary timer while a view is visible. Only extend it on the offline screen.
    m.watchdog.duration = 29
    if data.state = "offline" then m.watchdog.duration = 33
    m.watchdog.control = "start"
    if data.state = "idle" then return
    if data.state = "offline"
        resetView("offline", "RECONNECTING")
        drawStandby("Connection interrupted", "Your work is hidden until AVA reconnects.", "")
        return
    else if data.state = "waiting"
        if m.mode <> "waiting"
            resetView("waiting", "VERIFY THIS TV")
            drawStandby("Confirm on the laptop", "Check that these four digits match before approving this TV.", data.verify)
        end if
        return
    else if data.state = "ready"
        if m.mode <> "ready"
            resetView("ready", "CONNECTED")
            showIdleStatus()
        end if
    else if data.state = "clear"
        resetView("clear", "")
    else if data.state = "show"
        if m.mode <> "show" or m.revision <> data.revision
            resetView("show", "CONNECTED")
            if data.reviewClock <> invalid and eventsSample(data.frame) then startReviewClock(data.reviewClock)
            drawWork(data.frame, data.page)
            if m.displayHold <> invalid then m.displayHold.disableScreenSaver = true
        end if
    else
        return
    end if
    ' Give SceneGraph a render cycle before acknowledging a move to this TV.
    m.revision = data.revision
    m.settled.control = "start"
end sub

sub onSettled()
    if m.worker = invalid or m.revision < 0 then return
    m.worker.accepted = m.revision
end sub

sub onDeadline()
    if m.worker = invalid then return
    m.worker.closing = true
    linkEnded("offline")
end sub

sub linkEnded(reason as string)
    releaseLink()
    if m.mode = "pairing" or m.mode = "waiting"
        openKeypad(reason)
    else
        openHome(reason)
    end if
end sub

sub releaseLink()
    if m.worker <> invalid then m.worker.unobserveField("delivery")
    m.worker = invalid
end sub

sub closeDisplay()
    if m.hintTask <> invalid then m.hintTask.closing = true
    m.hintInterval.control = "stop"
    m.watchdog.control = "stop"
    resetView("leaving", "")
    if m.worker = invalid
        finishExit()
    else
        m.exitLimit.control = "start"
        m.worker.closing = true
    end if
end sub

sub finishExit()
    m.exitLimit.control = "stop"
    releaseLink()
    m.top.exitRequested = true
end sub

sub editPin(erase as boolean)
    if erase
        if len(m.pinText) > 0
            ' Pair was selected automatically at eight digits. Move focus back
            ' to the erased digit without keeping a second copy of the PIN.
            if m.keyIndex = 11
                m.keyIndex = int(val(right(m.pinText, 1))) - 1
                if m.keyIndex < 0 then m.keyIndex = 10
            end if
            m.pinText = left(m.pinText, len(m.pinText) - 1)
        end if
    else if len(m.pinText) < 8
        m.pinText = m.pinText + m.keys[m.keyIndex].text
        if len(m.pinText) = 8 then m.keyIndex = 11
    end if
    m.entryNote.text = ""
    updateKeypad()
end sub

function onKeyEvent(key as string, pressed as boolean) as boolean
    if not pressed then return false
    if m.mode = "leaving" then return true
    if key = "OK" and m.mode = "home"
        openKeypad("")
        return true
    end if
    if key = "OK" and (m.mode = "ready" or m.mode = "clear")
        toggleIdleStatus()
        return true
    end if
    if key = "back"
        if m.mode = "entry" and len(m.pinText) > 0
            editPin(true)
        else if m.mode = "entry"
            openHome("")
        else
            closeDisplay()
        end if
        return true
    end if
    if m.mode = "entry"
        column = m.keyIndex mod 3
        row = int(m.keyIndex / 3)
        if key = "up"
            row = (row + 3) mod 4
        else if key = "down"
            row = (row + 1) mod 4
        else if key = "left"
            column = (column + 2) mod 3
        else if key = "right"
            column = (column + 1) mod 3
        else if key = "replay"
            editPin(true)
            return true
        else if key = "OK"
            if m.keyIndex = 11
                pairNow()
            else
                editPin(m.keyIndex = 9)
            end if
            return true
        else
            return false
        end if
        m.keyIndex = 3 * row + column
        updateKeypad()
        return true
    end if
    if m.mode = "show"
        if m.eventReview <> invalid and m.page = 0
            if key = "OK"
                m.eventReview.held = not m.eventReview.held
                refreshEventReview()
                return true
            else if key = "up" or key = "down"
                stepBy = 1
                if key = "up" then stepBy = 3
                m.eventReview.index = (m.eventReview.index + stepBy) mod 4
                m.eventReview.held = true
                refreshEventReview()
                return true
            end if
        end if
        if key = "right" or key = "down" or key = "fastforward"
            goToPage(m.page + 1)
            return true
        else if key = "left" or key = "up" or key = "rewind"
            goToPage(m.page - 1)
            return true
        end if
    end if
    return false
end function
