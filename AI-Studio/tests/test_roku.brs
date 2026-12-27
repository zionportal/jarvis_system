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
            if m.text = "Wrapped source" then return { height: 80 }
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

sub readingChecks()
    frame = {
        kind: "radar", title: "Market Radar", subtitle: "Sources"
        sections: [
            {title: "Winter travel", subtitle: "Trend", lines: ["Sample", "Time", "Details"]}
            {title: "Sources", lines: ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"]}
            {title: "Checks", lines: ["Public", "Last", "Next", "Daily"]}
        ]
    }
    resetView("show", "CONNECTED")
    drawWork(frame, 0)
    sources = m.book.children[3].children
    requireCheck(m.stops.count() = 1 and sources[10].text = "Eight", "eight short radar sources fit with the checks")
    requireCheck(sources[3].translation[1] = sources[4].translation[1] and sources[3].translation[0] < sources[4].translation[0], "source counts share a row")

    frame.sections[1].lines[1] = "Wrapped source"
    frame.sections[1].lines.push("Nine")
    resetView("show", "CONNECTED")
    drawWork(frame, 0)
    card = m.book.children[3]
    requireCheck(card.children[5].translation[1] >= card.children[4].translation[1] + 80 and card.children[11].text = "Nine", "wrapped right label and unpaired last source remain readable")
    requireCheck(m.stops.count() = 2 and m.viewport.clippingRect[3] = card.translation[1], "first page ends before the next row")
    goToPage(1)
    requireCheck(m.book.translation[1] = -card.translation[1] and m.viewport.clippingRect[3] = m.viewHeight, "second page restores the full reading area")
    goToPage(0)
    requireCheck(m.viewport.clippingRect[3] = card.translation[1], "going back restores the first page boundary")

    lines = []
    for i = 1 to 34
        lines.push("Long message")
    end for
    resetView("show", "CONNECTED")
    drawWork({kind: "email", title: "Mail", sections: [{title: "Message", lines: lines}]}, 0)
    requireCheck(m.stops.count() > 1 and m.stops[1] = m.viewHeight - 80 and m.viewport.clippingRect[3] = m.viewHeight, "oversized email still overlaps a line at the page break")
    resetView("clear", "")
    requireCheck(m.viewport = invalid and m.pageLimits.count() = 0, "clear releases page content and limits")
end sub

sub main()
    m.failed = false
    m.body = fixtureGroup()
    m.canvas = {}
    m.top = {}
    m.watchdog = {duration: 29}
    m.settled = {}
    m.status = {}
    m.hint = {}
    m.counter = {}
    openKeypad("")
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

    readingChecks()
    m.worker = {accepted: -1}
    onDelivery(packet({state: "waiting", verify: "0000"}))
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
    if not m.failed then print "PASS complete"
end sub
