' Run only with the offline interpreter. The channel never packages these doubles.
sub requireCheck(ok as boolean, label as string)
    if ok
        print "PASS " + label
    else
        print "FAIL " + label
        m.failed = true
    end if
end sub

function fakeChild(kind as string) as object
    child = fixtureGroup()
    child.kind = kind
    m.children.push(child)
    return child
end function

function fixtureGroup() as object
    return {
        children: []
        createChild: fakeChild
        getChildCount: function() as integer
            return m.children.count()
        end function
        removeChildrenIndex: sub(n, start)
            for i = 1 to n
                m.children.delete(start)
            end for
        end sub
        localBoundingRect: function() as object
            return { height: 40 }
        end function
    }
end function

function packet(data as object) as object
    return {
        value: data
        getData: function() as object
            return m.value
        end function
    }
end function

sub main()
    m.failed = false
    m.body = fixtureGroup()
    m.canvas = {}
    m.top = {}
    m.watchdog = {duration: 29}
    m.settled = {}
    m.exitLimit = {}
    m.hintTask = {}
    m.hintInterval = {}
    m.cooling = false
    m.status = {}
    m.hint = {}
    m.counter = {}
    openKeypad("")
    requireCheck(m.hintTask.control = "RUN" and m.hintInterval.control = "start", "keypad starts a separate availability task")
    m.hintTask.control = "STOP"
    openKeypad("code")
    requireCheck(m.hintTask.control = "STOP", "quick keypad return respects the interval")
    onHintInterval()
    requireCheck(m.hintTask.control = "RUN" and m.cooling, "waiting keypad renews availability")
    m.hintTask.control = "STOP"
    m.canvas.visible = false
    onHintInterval()
    requireCheck(m.hintTask.control = "STOP" and not m.cooling, "no hint while hidden")
    m.canvas.visible = true
    m.worker = {}
    hintAvailable()
    requireCheck(m.hintTask.control = "STOP", "no hint with an existing link")
    m.worker = invalid
    requireCheck(m.keys.count() = 12 and m.keyIndex = 4, "numeric keypad starts centered")
    onKeyEvent("right", true)
    onKeyEvent("right", true)
    requireCheck(m.keyIndex = 3, "right wraps within a row")
    onKeyEvent("up", true)
    onKeyEvent("up", true)
    requireCheck(m.keyIndex = 9, "up wraps to Delete")
    onKeyEvent("right", true)
    for i = 1 to 8
        onKeyEvent("OK", true)
    end for
    requireCheck(len(m.pinText) = 8 and m.keyIndex = 11, "eight entries select Pair")
    hintAvailable()
    requireCheck(m.hintTask.control = "RUN" and m.hintTask.pin = invalid, "availability never receives the entered digits")
    m.hintTask.control = "STOP"
    onKeyEvent("back", true)
    requireCheck(len(m.pinText) = 7 and m.keyIndex = 10, "Back returns to the last digit including zero")
    onKeyEvent("right", true)
    onKeyEvent("OK", true)
    requireCheck(m.mode = "entry" and m.entryNote.text <> "", "incomplete input stays on the keypad")

    openKeypad("")
    for i = 1 to 8
        onKeyEvent("OK", true)
    end for
    onKeyEvent("replay", true)
    requireCheck(m.keyIndex = 4 and len(m.pinText) = 7, "Replay returns to the last nonzero digit")
    onKeyEvent("OK", true)
    requireCheck(m.keyIndex = 11 and len(m.pinText) = 8, "corrected input can pair")
    requireCheck(pairingDigits(m.pinText, 8) and not pairingDigits("x", 8), "pairing input validation")
    requireCheck(not validGrant({verify: "0000"}) and not validGrant({access: "", verify: "0000"}), "reject missing or empty grants")
    requireCheck(not validUpdate({state: "show", revision: 3}, 2), "reject absent frame")
    requireCheck(not validUpdate({state: "clear", revision: 1}, 3), "reject stale revision")
    requireCheck(not validUpdate({state: "other", revision: 3}, 2), "reject unknown state")
    requireCheck(validUpdate({state: "closed"}, 3) and accessEnded(410), "accept session end")
    requireCheck(pollDelay(30, true, 1) = 0 and pollDelay(30, false, 4) = 1500, "send receipts promptly and throttle idle polls")

    m.worker = {accepted: -1}
    onDelivery(packet({state: "waiting", verify: "0000"}))
    onHintInterval()
    requireCheck(m.hintTask.control = "STOP" and not m.cooling, "no renewal while verifying")
    requireCheck(m.mode = "waiting" and m.pinText = "" and m.keys.count() = 0, "pairing entry cleared on verification")
    onDelivery(packet({state: "ready", revision: 2}))
    requireCheck(m.mode = "ready" and m.canvas.visible, "approved TV shows connected status")
    onSettled()
    requireCheck(m.worker.accepted = 2, "approval receipt after settling")
    frame = {kind: "radar", title: "Fixture", sections: [{title: "Test", lines: ["Public example"]}]}
    onDelivery(packet({state: "show", revision: 3, page: 0, frame: frame}))
    requireCheck(m.mode = "show" and m.book <> invalid and m.worker.accepted = 2, "show awaits render receipt")
    onSettled()
    requireCheck(m.worker.accepted = 3, "render receipt")
    m.stops = [0, 400, 800]
    onKeyEvent("right", true)
    onKeyEvent("down", true)
    onKeyEvent("right", true)
    requireCheck(m.page = 2 and m.book.translation[1] = -800, "last page bounded")
    onKeyEvent("left", true)
    requireCheck(m.page = 1, "previous page")
    onDelivery(packet({state: "clear", revision: 4}))
    requireCheck(not m.canvas.visible and m.body.getChildCount() = 0 and m.book = invalid, "clear hides and removes content")
    onKeyEvent("OK", true)
    requireCheck(m.canvas.visible and m.book = invalid and m.mode = "clear", "OK reveals status only")
    onKeyEvent("OK", true)
    onSettled()
    requireCheck(not m.canvas.visible and m.worker.accepted = 4, "dark mode preserves clear receipt")
    onDelivery(packet({state: "offline"}))
    requireCheck(m.mode = "offline" and m.watchdog.duration >= 33, "backoff plus request plus two seconds of margin")
    onDelivery(packet({state: "ready", revision: 4}))
    requireCheck(m.mode = "ready" and m.watchdog.duration = 29, "recovery restores normal watchdog")
    m.worker = invalid
    hintAvailable()
    requireCheck(m.hintTask.control = "STOP", "no availability outside entry")
    openKeypad("expired")
    requireCheck(m.hintTask.control = "RUN", "return to keypad resumes availability after the interval")
    onKeyEvent("back", true)
    requireCheck(m.hintTask.closing and m.hintInterval.control = "stop" and m.top.exitRequested, "exit cancels hint and timer")
    if not m.failed then print "PASS complete"
end sub
