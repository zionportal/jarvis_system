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
    child.visible = true
    if kind = "Poster" then child.loadStatus = "ready"
    if m.failArtwork = true
        child.failArtwork = true
        if kind = "Poster" then child.loadStatus = "failed"
    end if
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

function fixtureLink() as object
    return {
        closing: false
        observeField: sub(field, callback)
            m.watching = field
        end sub
        unobserveField: sub(field)
            m.watching = ""
        end sub
    }
end function

sub checkHomeProtocol()
    ticket = "VGVzdA=="
    section = {
        value: ""
        writes: 0
        flushes: 0
        read: function(key)
            return m.value
        end function
        write: function(key, value)
            m.value = value
            m.writes = m.writes + 1
            return key = "ticket"
        end function
        flush: function()
            m.flushes = m.flushes + 1
            return true
        end function
    }
    request = homeRequest(section)
    requireCheck(request.count() = 2 and request.op = "available" and request.zone = "tv", "first hint has no identity")
    requireCheck(saveTicket(section, request.ticket, ticket), "save the first validated ticket")
    request = homeRequest(section)
    requireCheck(request.count() = 3 and request.ticket = ticket, "next hint adds only the ticket")
    requireCheck(saveTicket(section, request.ticket, ticket) and section.writes = 1 and section.flushes = 1, "no duplicate registry write")
    requireCheck(saveTicket(section, request.ticket, "YWJj") and section.writes = 2 and section.flushes = 2, "rotated ticket flushed once")
    section.value = "invalid!"
    requireCheck(homeRequest(section).count() = 2 and not saveTicket(invalid, invalid, ticket), "unusable registry fails back to manual")
    requireCheck(validTicket(ticket) and validTicket("VGVzdA") and validTicket("YWJj+/8="), "padded and unpadded base64")
    requireCheck(not validTicket("") and not validTicket("A=A=") and not validTicket("AA#A"), "invalid ticket shapes")
    requireCheck(validTicket(string(320, "A")) and not validTicket(string(324, "A")), "ticket size limit")
    requireCheck(homeOffer(invalid) = invalid and homeOffer({state: "manual"}) = invalid, "missing home response or ticket")
    requireCheck(homeOffer({state: "unknown", ticket: ticket}) = invalid, "unknown home state")
    offer = homeOffer({state: "match", ticket: ticket, phrase: "Sea Sky Lantern"})
    requireCheck(offer.count() = 2 and offer.phrase = "Sea Sky Lantern" and offer.ticket = invalid, "only the comparison words reach the scene")
    for each phrase in ["Sea Sky", "sea Sky Lantern", "Sea Sky Lamp1", "Sea  Sky Ocean", "Sea Sky Mountain", "XX Sea Sun"]
        requireCheck(homeOffer({state: "match", ticket: ticket, phrase: phrase}) = invalid, "bad comparison phrase rejected")
    end for
    requireCheck(homeOffer({state: "remembered", ticket: ticket, phrase: "Sea Sky Lantern"}) = invalid, "remembered cannot request comparison")
    requireCheck(homeOffer({state: "connect", ticket: ticket}) = invalid, "connect needs a grant")
    offer = homeOffer({state: "connect", ticket: ticket, access: "fixture"})
    requireCheck(offer.count() = 1 and offer.state = "connect" and offer.access = invalid, "connect delivers no credentials")
end sub

function campaignFixture() as object
    rows = [
        {title: "Truck accident lawyer", subtitle: "Brunswick, GA", lines: ["#4", "Up 2", "Manual · 2026-12-26"]}
        {title: "Keyword watch", lines: ["#4 · Truck accident lawyer", "#6 · Car accident lawyer", "#8 · Personal injury", "#11 · Motorcycle"]}
        {title: "Rank history", lines: ["2026-12-01 · #9", "2026-12-05 · #8", "2026-12-10 · #7", "2026-12-13 · #8", "2026-12-17 · #7", "2026-12-21 · #6", "2026-12-26 · #4"]}
        {title: "Who’s ahead", lines: ["#1 · Coastal Legal", "#2 · Harbor Law", "#3 · Oak & Bay"]}
        {title: "Next move", subtitle: "Top 3 plan", lines: ["Build a truck crash guide", "Planned · 2026-12-30"]}
        {title: "Media status", lines: ["Article · Draft", "Voice-over · Planned", "Short video · Ready"]}
    ]
    return {kind: "campaign", title: "Sample Coast Law", subtitle: "Demo campaign", sections: rows}
end function

sub checkCampaign()
    frame = campaignFixture()
    board = campaignBoard(frame)
    requireCheck(validFrame(frame) and board <> invalid, "campaign fits the ordinary text protocol")
    if board = invalid then return
    requireCheck(board.history.count() = 7 and board.history[0].rank = 9 and board.history[6].rank = 4, "only measured observations in order")
    requireCheck(board.watch.count() = 4 and board.ahead[1][1] = "Harbor Law" and board.media[1][1] = "Planned", "watch, comparisons and saved statuses")
    onDelivery(packet({state: "show", revision: 5, frame: frame, page: 0}))
    requireCheck(m.hud <> invalid and m.worker.accepted = 4, "campaign waits for a render receipt")
    if m.hud = invalid then return
    requireCheck(m.hud.visible and not m.trim.visible and not m.reading.visible and m.page = 0, "campaign opens on the overview")
    posters = 0
    for each node in m.hud.children
        if node.kind = "Poster"
            posters = posters + 1
            requireCheck(node.uri = "pkg:/images/campaign.jpg", "only packaged campaign artwork")
        end if
    end for
    requireCheck(posters = 1, "one campaign backdrop")
    onSettled()
    requireCheck(m.worker.accepted = 5, "campaign receipt after settling")
    onKeyEvent("right", true)
    requireCheck(m.page = 1 and m.trim.visible and m.reading.visible and not m.hud.visible and m.book.translation[1] = 0, "right opens complete original text")
    onKeyEvent("up", true)
    requireCheck(m.page = 0 and m.hud.visible and not m.trim.visible, "up returns to the overview")
    onKeyEvent("down", true)
    onKeyEvent("left", true)
    requireCheck(m.page = 0 and m.hud.visible and not m.reading.visible, "down and left preserve overview navigation")
    onDelivery(packet({state: "clear", revision: 6}))
    requireCheck(not m.canvas.visible and m.hud = invalid and m.reading = invalid and m.body.getChildCount() = 0, "clear removes both campaign surfaces")
    onSettled()

    frame.sections[0].lines = ["No position recorded", "No comparison", "No reading"]
    frame.sections[1].lines = ["— · Truck accident lawyer"]
    frame.sections[2].lines = ["No comparable history"]
    frame.sections[3].lines = ["No verified comparisons"]
    frame.sections[4] = {title: "Next move", subtitle: "Content plan", lines: ["No saved deliverables"]}
    frame.sections[5].lines = ["Article · Not set", "Voice-over · Not set", "Short video · Not set"]
    board = campaignBoard(frame)
    requireCheck(board <> invalid and board.history.count() = 0 and board.ahead.count() = 0, "missing history and competitors stay empty")
    onDelivery(packet({state: "show", revision: 7, frame: frame, page: 0}))
    requireCheck(m.hud <> invalid and m.worker.accepted = 6, "empty statistics render without a fabricated rank")
    onDelivery(packet({state: "offline"}))
    requireCheck(m.hud = invalid and m.reading = invalid and m.trim.visible, "offline removes the entire campaign")

    frame = campaignFixture()
    frame.sections[2].lines = ["2026-12-24 · #6", "2026-12-18 · #4"]
    requireCheck(campaignBoard(frame) = invalid, "unordered observations do not form a trend")
    frame.sections[2].lines = ["2026-12-18 · #6", "2026-12-26 · #3"]
    requireCheck(campaignBoard(frame) = invalid, "last observation must match the focus rank")
    frame.sections[0].lines[1] = "Sources disagree"
    frame.sections[1].lines[0] = "Conflict · Truck accident lawyer"
    requireCheck(campaignBoard(frame) = invalid, "disputed readings cannot have a trend")
    frame.sections[2].lines = ["No comparable history"]
    frame.sections[1].lines[1] = "#6 · Accident · Lawyer"
    board = campaignBoard(frame)
    requireCheck(board <> invalid and board.watch[1][1] = "Accident · Lawyer", "disputed readings retain complete watch terms")
    frame = campaignFixture()
    frame.sections[1].lines[0] = "#4 · Other term"
    requireCheck(campaignBoard(frame) = invalid, "mismatched search term stays in text mode")
    frame.sections[1].lines[0] = "#3 · Truck accident lawyer"
    requireCheck(campaignBoard(frame) = invalid, "watch must match the focus rank")
    frame = campaignFixture()
    frame.sections[4].lines[1] = "Planned · 2026-13-30"
    requireCheck(campaignBoard(frame) = invalid, "malformed due date stays in text mode")
    frame = campaignFixture()
    frame.sections[5].lines[0] = "Article · Unknown"
    requireCheck(validFrame(frame) and campaignBoard(frame) = invalid, "unrecognized media status falls back to text")
    onDelivery(packet({state: "show", revision: 8, frame: frame, page: 0}))
    requireCheck(m.hud = invalid and m.reading.visible and m.trim.visible and m.book <> invalid, "generic campaign still opens as a reading view")
    m.body.failArtwork = true
    onDelivery(packet({state: "show", revision: 9, frame: campaignFixture(), page: 0}))
    requireCheck(m.hud = invalid and m.reading.visible and m.trim.visible, "missing art preserves the full reading view")
    m.body.failArtwork = false
    onDelivery(packet({state: "show", revision: 10, frame: campaignFixture(), page: 1}))
    requireCheck(m.page = 1 and m.reading.visible and not m.hud.visible, "controller paging opens details directly")
    onKeyEvent("left", true)
    onSettled()

    ' A new selection and a subsequent save share the same campaign identity.
    ' No intervening clear, new connection or second expand is required.
    nextFrame = campaignFixture()
    nextFrame.sections[0].title = "Car accident lawyer"
    nextFrame.sections[0].lines = ["#6", "No comparison", "Manual · 2026-12-26"]
    nextFrame.sections[1].lines = ["#6 · Car accident lawyer", "#4 · Truck accident lawyer"]
    nextFrame.sections[2].lines = ["No comparable history"]
    onDelivery(packet({state: "show", revision: 11, frame: nextFrame, page: 0}))
    requireCheck(m.worker.accepted = 10 and m.hud <> invalid, "new keyword waits for its own render")
    if m.hud = invalid then return
    requireCheck(hasHudLabel("Car accident lawyer") and hasHudLabel("#6") and hasHudLabel("Draft"), "rank and heading follow the laptop selection")
    onSettled()
    requireCheck(m.worker.accepted = 11, "new keyword acknowledged after rendering")
    saved = parseJson(formatJson(nextFrame))
    saved.sections[5].lines[0] = "Article · Ready"
    onDelivery(packet({state: "show", revision: 12, frame: saved, page: 0}))
    requireCheck(m.worker.accepted = 11 and m.hud <> invalid, "same-keyword update waits for a new render")
    if m.hud = invalid then return
    requireCheck(hasHudLabel("Car accident lawyer") and hasHudLabel("Ready", 2) and not hasHudLabel("Draft"), "saved media status replaces the previous draft")
    onSettled()
    requireCheck(m.worker.accepted = 12, "saved status acknowledged after rendering")
    ' Two keywords can share every reading. The first watch row follows the focus.
    tied = parseJson(formatJson(saved))
    tied.sections[0].title = "Pedestrian injury lawyer"
    tied.sections[1].lines[0] = "#6 · Pedestrian injury lawyer"
    onDelivery(packet({state: "show", revision: 13, frame: tied, page: 0}))
    requireCheck(m.worker.accepted = 12 and m.hud <> invalid, "equal-rank selection waits for redraw")
    if m.hud = invalid then return
    requireCheck(hasHudLabel("Pedestrian injury lawyer") and hasHudLabel("#6"), "equal rank still updates the focus heading")
    requireCheck(not hasHudLabel("Car accident lawyer"), "equal rank clears the previous heading")
    onSettled()
    requireCheck(m.worker.accepted = 13, "equal-rank selection acknowledged after rendering")
    onDelivery(packet({state: "ready", revision: 14}))
    requireCheck(m.hud = invalid and m.reading = invalid and m.trim.visible, "fresh session never displays the last campaign")
end sub

function hasHudLabel(value as string, minimum = 1 as integer) as boolean
    matches = 0
    for each node in m.hud.children
        if node.kind = "Label" and node.text = value then matches = matches + 1
    end for
    return matches >= minimum
end function

function sampleEventsFixture() as object
    rows = [
        {title: "2:30 PM", subtitle: "30 min", lines: ["Content planning"]}
        {title: "3:45 PM", subtitle: "45 min", lines: ["Review the campaign"]}
        {title: "5:00 PM", subtitle: "30 min", lines: ["Record the podcast"]}
    ]
    return {kind: "calendar", title: "Events", subtitle: "Sample data · Design review", sections: rows}
end function

function eventGeometry(index as integer) as boolean
    layouts = [
        [[104, 226, 1120, 720], [1256, 226, 560, 720]]
        [[104, 226, 1712, 720]]
        [[104, 226, 1712, 532], [104, 810, 840, 136], [976, 810, 840, 136]]
        [[104, 226, 552, 720], [684, 226, 552, 720], [1264, 226, 552, 720]]
    ]
    boxes = layouts[index]
    sizes = 0
    panels = 0
    posters = 0
    labels = []
    for each node in m.hud.children
        x = node.translation[0]
        y = node.translation[1]
        if node.kind = "Label"
            r = x + node.width * node.scale[0]
            b = y + node.height * node.scale[1]
            if x < 96 or y < 54 or r > 1824 or b > 1026 then return false
            for each other in labels
                if x < other[2] and r > other[0] and y < other[3] and b > other[1] then return false
            end for
            labels.push([x, y, r, b])
            for each bounds in boxes
                above = x = bounds[0] and r <= bounds[0] + bounds[2] and b <= bounds[1] and y >= bounds[1] - 50
                sizeText = bounds[2].toStr() + " × " + bounds[3].toStr() + " px"
                if node.text = sizeText and above then sizes = sizes + 1
            end for
        else if node.kind = "Rectangle"
            if node.width > 500
                for each bounds in boxes
                    if x = bounds[0] and y = bounds[1] and node.width = bounds[2] and node.height = bounds[3] then panels = panels + 1
                end for
            end if
        else if node.kind = "Poster"
            posters = posters + 1
            if x <> 106 or y <> 228 or not node.loadSync then return false
            if node.visible = (node.loadStatus = "failed") then return false
            if node.width <> boxes[0][2] - 4 or node.height <> boxes[0][3] - 4 then return false
            if index = 0 and node.uri <> "pkg:/images/events.jpg" then return false
            if index = 2 and node.uri <> "pkg:/images/events-wide.jpg" then return false
        else
            return false
        end if
    end for
    if index = 0 or index = 2
        if posters <> 1 then return false
    else if posters <> 0
        return false
    end if
    return sizes = boxes.count() and panels = boxes.count()
end function

function eventTabs(index as integer) as boolean
    names = ["A · Focus", "B · Agenda", "C · Wide", "D · Columns"]
    found = 0
    for each node in m.hud.children
        if node.kind = "Label" and node.translation[1] = 115
            if found > 3 then return false
            if node.text <> names[found] then return false
            if (node.color = m.ice) <> (found = index) then return false
            found = found + 1
        end if
    end for
    return found = 4
end function

function eventRings() as boolean
    lit = [0, 0, 0]
    arcs = [0, 0, 0]
    ticks = [0, 0, 0]
    colors = ["0x79F6FFFF", "0xFFD18AFF", "0xC3B6FFFF"]
    for each node in m.hud.children
        if node.kind = "Rectangle" and node.rotation <> invalid
            i = int((node.translation[0] - 104) / 580)
            if node.width = 18 and node.height = 10
                arcs[i] = arcs[i] + 1
                if node.color = colors[i] then lit[i] = lit[i] + 1
            else if node.height = 6 or node.height = 15
                ticks[i] = ticks[i] + 1
            end if
        end if
    end for
    for i = 0 to 2
        if arcs[i] <> 60 or ticks[i] <> 60 then return false
    end for
    return lit[0] = 30 and lit[1] = 45 and lit[2] = 30
end function

sub checkEventDesign(index as integer)
    requireCheck(hasHudLabel("A V A") and hasHudLabel("AI STUDIO") and hasHudLabel("MON, DEC 28    /    CENTRAL"), "sample day and AVA identity")
    requireCheck(hasHudLabel("Up / Down   Step") and hasHudLabel("Right   Details") and hasHudLabel("Back   Disconnect"), "remote guidance")
    if index = 0 or index = 2
        requireCheck(hasHudLabel("UP NEXT") and hasHudLabel("MONDAY, DECEMBER 28") and hasHudLabel("30 minutes · Central time"), "bridge leads with sample date, appointment and duration")
        requireCheck(hasHudLabel("30 min") and hasHudLabel("45 min"), "both later durations")
        if index = 0 then requireCheck(hasHudLabel("LATER TODAY") and hasHudLabel("Central time"), "Focus groups both later appointments")
    else if index = 1
        requireCheck(hasHudLabel("Monday, December 28") and hasHudLabel("CENTRAL") and hasHudLabel("3 events · 1h 45m scheduled"), "shared Agenda date, zone and computed total")
        requireCheck(hasHudLabel("30 min", 2) and hasHudLabel("45 min"), "all three Agenda durations")
    else
        requireCheck(hasHudLabel("MIN", 3) and hasHudLabel("30", 2) and hasHudLabel("45") and eventRings(), "full hour scales and matching 30, 45 and 30 minute arcs")
        requireCheck(hasHudLabel("Ends 3:00 PM · Central") and hasHudLabel("Ends 4:30 PM · Central") and hasHudLabel("Ends 5:30 PM · Central"), "all three computed Central end times")
    end if
end sub

function sampleTime(elapsed as integer) as object
    return {
        elapsed: elapsed
        totalMilliseconds: function() as integer
            return m.elapsed
        end function
    }
end function

sub checkEventRotation(frame as object)
    names = ["A · Focus", "B · Agenda", "C · Wide", "D · Columns"]
    initialNodes = m.hud.getChildCount()
    requireCheck(m.eventTimer.duration = 24 and m.eventTimer.control = "start", "sample starts a 24 second cycle")
    m.eventClock = sampleTime(11500)
    onEventCycle()
    requireCheck(m.eventReview.index = 0 and m.eventTimer.duration = 12.5, "early callback waits out the rest of the cycle")
    for n = 1 to 4
        m.eventClock = sampleTime(24000)
        onEventCycle()
        index = n mod 4
        requireCheck(m.eventReview.index = index and eventTabs(index), "rotation advances to " + names[index])
        requireCheck(eventGeometry(index), "native dimensions, safe area and no overlapping labels for " + names[index])
        requireCheck(hasHudLabel(frame.title) and hasHudLabel(frame.subtitle), "sample marking on " + names[index])
        requireCheck(m.eventTimer.control = "start" and m.eventTimer.duration = 24 and hasHudLabel("OK   Hold   ·   24 s"), "fresh timer and visible hold control")
        for each item in frame.sections
            requireCheck(hasHudLabel(item.title) and hasHudLabel(item.lines[0]), "appointment " + item.title + " on " + names[index])
        end for
        checkEventDesign(index)
    end for
    requireCheck(m.hud.getChildCount() = initialNodes and m.body.getChildCount() = 2, "no accumulated layers after full rotation")
    requireCheck(m.worker.accepted = 15 and m.revision = 15 and m.displayHold.disableScreenSaver, "rotation preserves receipt, revision and screen hold")
    requireCheck(not onKeyEvent("OK", false) and not m.eventReview.held, "release never toggles hold")
    onKeyEvent("OK", true)
    onEventCycle()
    requireCheck(m.eventReview.index = 0 and m.eventTimer.control = "stop" and hasHudLabel("OK   Resume"), "OK holds the current layout through late timer events")
    onKeyEvent("up", true)
    requireCheck(m.eventReview.index = 3 and m.eventReview.held, "Up wraps back to Columns")
    onKeyEvent("down", true)
    requireCheck(m.eventReview.index = 0 and m.page = 0, "Down wraps forward to Focus")
    onKeyEvent("OK", true)
    requireCheck(not m.eventReview.held and m.eventTimer.duration = 24 and m.eventTimer.control = "start", "resume allows a full interval")
    onKeyEvent("down", true)
    requireCheck(m.eventReview.index = 1 and m.eventReview.held and m.eventTimer.control = "stop", "manual step from auto holds Agenda")
    onKeyEvent("right", true)
    onEventCycle()
    requireCheck(m.page = 1 and m.eventClock = invalid and m.eventTimer.control = "stop", "reader details silence the rotation")
    onKeyEvent("left", true)
    requireCheck(m.page = 0 and m.eventReview.index = 1 and m.eventReview.held and hasHudLabel(names[1]), "return from details preserves a manual hold")
    onKeyEvent("OK", true)
    onKeyEvent("right", true)
    requireCheck(m.eventTimer.control = "stop", "reader also suspends automatic rotation")
    onKeyEvent("left", true)
    requireCheck(m.eventTimer.control = "start" and m.eventTimer.duration = 24, "return to automatic overview restarts its interval")
end sub

sub checkEventsSample()
    frame = sampleEventsFixture()
    requireCheck(validFrame(frame) and eventsSample(frame), "exact Events design sample matches")
    onSettled()
    previous = m.worker.accepted
    onDelivery(packet({state: "show", revision: 15, frame: frame, page: 0}))
    requireCheck(m.hud <> invalid and m.worker.accepted = previous, "Events overview waits for its own render")
    if m.hud = invalid then return
    requireCheck(m.hud.visible and not m.reading.visible and not m.trim.visible, "Events opens on its native overview")
    requireCheck(hasHudLabel(frame.title) and hasHudLabel(frame.subtitle), "design review is clearly marked as sample data")
    requireCheck(hasHudLabel("1120 × 720 px") and hasHudLabel("560 × 720 px"), "actual card sizes")
    requireCheck(eventGeometry(0), "both Focus measurements sit above the cards and all text stays in the five percent safe area")
    for each item in frame.sections
        requireCheck(hasHudLabel(item.title) and hasHudLabel(item.subtitle) and hasHudLabel(item.lines[0]), "Events shows the appointment at " + item.title)
    end for
    requireCheck(hasHudLabel("30 min") and hasHudLabel("30 minutes · Central time"), "both half-hour appointments retain their durations")
    m.hud.failArtwork = true
    drawEventsSample(frame)
    requireCheck(eventGeometry(0) and hasHudLabel("Content planning") and hasHudLabel("LATER TODAY"), "failed local bridge keeps the dark card, title and later list")
    m.hud.failArtwork = false
    drawEventsSample(frame)
    onSettled()
    requireCheck(m.worker.accepted = 15, "Events acknowledges the settled render")
    checkEventRotation(frame)
    onKeyEvent("right", true)
    requireCheck(m.page = 1 and m.reading.visible and m.trim.visible and not m.hud.visible, "Events keeps the complete reader behind the overview")
    onKeyEvent("left", true)
    requireCheck(m.page = 0 and m.hud.visible and not m.reading.visible, "Events returns to the overview")
    ' Catch up, hold locally, and rejoin the same rotation after a late poll.
    m.eventReview.held = false
    m.reviewOffset = 7000
    m.reviewElapsed = sampleTime(43000)
    refreshEventReview()
    requireCheck(m.eventReview.index = 2 and m.eventTimer.duration = 22 and m.worker.sampleSlot = 3, "late display aligns with Wide")
    onKeyEvent("OK", true)
    requireCheck(m.eventReview.index = 2 and m.worker.sampleSlot = 7, "held view reported")
    m.reviewElapsed = sampleTime(70000)
    onKeyEvent("OK", true)
    requireCheck(m.eventReview.index = 3 and m.eventTimer.duration = 19 and m.worker.sampleSlot = 4, "resume catches up to Columns")
    m.reviewElapsed = sampleTime(91000)
    m.eventClock = sampleTime(23000)
    onEventCycle()
    requireCheck(m.eventReview.index = 0 and m.eventTimer.duration = 22, "shared clock returns to bridge after wrap")
    m.reviewElapsed = invalid
    startReviewClock([0, 330001])
    requireCheck(m.reviewElapsed = invalid, "reject obsolete review clock")

    for i = 0 to 2
        other = sampleEventsFixture()
        other.sections[i].title = "2:31 PM"
        requireCheck(not eventsSample(other), "Events rejects changed start time " + i.toStr())
        other = sampleEventsFixture()
        other.sections[i].subtitle = "20 min"
        requireCheck(not eventsSample(other), "Events rejects changed duration " + i.toStr())
        other = sampleEventsFixture()
        other.sections[i].lines[0] = "Private appointment"
        requireCheck(not eventsSample(other), "Events rejects changed title " + i.toStr())
    end for
    other = sampleEventsFixture()
    other.kind = "day"
    requireCheck(not eventsSample(other), "Events requires the calendar kind")
    other = sampleEventsFixture()
    other.title = "events"
    requireCheck(not eventsSample(other), "Events requires the exact title")
    other = sampleEventsFixture()
    other.sections.pop()
    requireCheck(not eventsSample(other), "Events requires three sections")
    other = sampleEventsFixture()
    other.sections[1].lines.push("Private details")
    requireCheck(not eventsSample(other), "Events rejects extra lines")
    other = sampleEventsFixture()
    other.sections[0].extra = "different schema"
    requireCheck(not eventsSample(other), "Events rejects extra section fields")
    other = sampleEventsFixture()
    other.extra = "different schema"
    requireCheck(not eventsSample(other), "Events rejects extra frame fields")
    other = sampleEventsFixture()
    other.subtitle = "Today's calendar"
    onDelivery(packet({state: "show", revision: 16, frame: other, page: 0}))
    onEventCycle()
    requireCheck(m.eventReview = invalid and m.eventClock = invalid and m.eventTimer.control = "stop", "ordinary calendar cancels rotation and ignores old callbacks")
    requireCheck(m.hud = invalid and m.reading.visible and m.trim.visible, "real calendar replaces the sample and keeps the ordinary reader")
    onSettled()
    onDelivery(packet({state: "show", revision: 17, frame: frame, page: 1}))
    requireCheck(m.eventTimer.control = "stop", "controller requesting details does not arm rotation")
    requireCheck(m.page = 1 and m.reading.visible and not m.hud.visible, "Events honors controller paging on arrival")
    onKeyEvent("left", true)
    requireCheck(m.eventReview.index = 0 and m.eventTimer.control = "start", "fresh overview starts at Focus")
    onDelivery(packet({state: "clear", revision: 18}))
    onEventCycle()
    requireCheck(m.eventReview = invalid and m.eventTimer.control = "stop" and not m.displayHold.disableScreenSaver, "clear disarms review and releases screen hold")
    requireCheck(m.hud = invalid and m.reading = invalid and m.body.getChildCount() = 0, "clear removes all Events content")
    onSettled()
    requireCheck(m.worker.accepted = 18, "Events clear is acknowledged normally")
    onDelivery(packet({state: "show", revision: 19, frame: frame, page: 0}))
    onDelivery(packet({state: "offline"}))
    onEventCycle()
    requireCheck(m.eventReview = invalid and m.eventClock = invalid and not m.displayHold.disableScreenSaver, "offline cancels Events and releases screen hold")
    onDelivery(packet({state: "show", revision: 20, frame: frame, page: 0}))
    onDelivery(packet({state: "show", revision: 21, frame: campaignFixture(), page: 0}))
    onEventCycle()
    onKeyEvent("down", true)
    requireCheck(m.page = 1 and m.reading.visible and m.eventReview = invalid and m.displayHold.disableScreenSaver, "campaign keeps its own paging and hold after Events")
    onDelivery(packet({state: "ready", revision: 22}))
end sub

sub main()
    m.failed = false
    checkHomeProtocol()
    m.body = fixtureGroup()
    m.trim = fixtureGroup()
    m.canvas = {}
    m.top = {}
    m.ice = "0x80F7FFFF"
    m.paper = "0xF1FBFFFF"
    m.muted = "0xB4D3E7FF"
    m.amber = "0xFFDA9FFF"
    m.rule = "0x285A72FF"
    m.watchdog = {duration: 29}
    m.settled = {}
    m.eventTimer = {duration: 24, control: "stop"}
    m.displayHold = {disableScreenSaver: false}
    m.exitLimit = {}
    m.hintTask = fixtureLink()
    m.hintInterval = {}
    m.cooling = false
    m.status = {}
    m.hint = {}
    m.counter = {}
    openHome("")
    requireCheck(m.hintTask.control = "RUN" and m.hintInterval.control = "start", "home starts a separate availability task")
    requireCheck(m.mode = "home" and m.homeTitle.text = "Waiting for laptop" and m.keys.count() = 0 and m.digits.count() = 0, "launch has no numeric prompt")
    requireCheck(instr(1, m.hint.text, "Pair manually") > 0 and not onKeyEvent("OK", false), "manual choice is visible and key release is inert")
    m.hintTask.control = "STOP"
    onKeyEvent("OK", true)
    requireCheck(m.mode = "entry" and m.keys.count() = 12 and m.pinText = "" and m.hintTask.closing, "OK opens only the keypad and cancels availability")
    onOffer(packet({state: "connect"}))
    requireCheck(m.mode = "entry" and m.worker = invalid, "empty manual keypad wins a delayed reconnect race")
    onKeyEvent("back", true)
    onOffer(packet({state: "match", phrase: "Sea Sky Lantern"}))
    requireCheck(m.mode = "home" and m.hintTask.control = "STOP" and m.homeTitle.text = "Waiting for laptop", "Back respects the interval and ignores a late phrase")
    onHintInterval()
    requireCheck(m.hintTask.control = "RUN" and m.cooling, "waiting screen renews availability")
    nodes = m.body.getChildCount()
    onOffer(packet({state: "match", phrase: "Sea Sky Lantern"}))
    requireCheck(m.homeTitle.text = "Sea Sky Lantern" and m.keys.count() = 0 and m.digits.count() = 0, "comparison is the main heading without a keypad")
    onOffer(packet({state: "remembered"}))
    requireCheck(m.homeTitle.text = "Waiting for laptop" and m.keys.count() = 0 and m.status.text = "TV REMEMBERED", "remembered clears comparison and waits")
    onOffer(packet({state: "manual"}))
    requireCheck(m.mode = "home" and m.keys.count() = 0 and instr(1, m.homeHelp.text, "press OK") > 0, "legacy and off-home responses explain manual pairing")
    onKeyEvent("OK", true)
    requireCheck(m.mode = "entry" and m.keys.count() = 12, "manual fallback works without home support")
    onKeyEvent("back", true)
    onHintInterval()
    onOffer(packet({state: "offline"}))
    requireCheck(m.status.text = "RETRYING" and m.keys.count() = 0 and m.body.getChildCount() = nodes, "offline keeps one waiting screen")
    onKeyEvent("OK", true)
    requireCheck(m.mode = "entry" and m.pinText = "", "manual fallback works while offline")
    onHintInterval()
    requireCheck(m.hintTask.closing and not m.cooling, "manual mode pauses availability even with no digits")
    onKeyEvent("back", true)
    requireCheck(m.mode = "home" and m.cooling and not m.hintTask.closing, "Back resumes overdue availability immediately")
    onOffer(packet({state: "match", phrase: "Sea Sky Lantern"}))
    onKeyEvent("OK", true)
    onKeyEvent("OK", true)
    onOffer(packet({state: "connect"}))
    requireCheck(m.homeTitle = invalid and m.worker = invalid and len(m.pinText) = 1 and m.hintTask.closing, "first digit wins a reconnect race")
    onKeyEvent("back", true)
    onOffer(packet({state: "connect"}))
    requireCheck(m.mode = "entry" and m.pinText = "" and m.worker = invalid, "erase cannot revive a cancelled offer")
    onKeyEvent("back", true)
    onOffer(packet({state: "connect"}))
    requireCheck(m.mode = "home" and m.worker = invalid, "return cannot revive a cancelled connect")
    onHintInterval()
    onOffer(packet({state: "connect"}))
    requireCheck(m.mode = "joining" and m.worker.accepted = 0 and m.worker.watching = "delivery" and m.hintTask = invalid, "hand off the approved Task without a code")
    onDelivery(packet({state: "ready", revision: 2}))
    requireCheck(m.mode = "ready" and m.book = invalid and m.worker.accepted = 0, "empty home session awaits render")
    onSettled()
    requireCheck(m.worker.accepted = 2, "home connection uses ordinary render receipt")
    onDelivery(packet({state: "closed", reason: "expired"}))
    requireCheck(m.mode = "home" and m.worker = invalid and m.cooling and m.keys.count() = 0, "home session returns to waiting without an early poll")
    m.hintTask = fixtureLink()
    m.hintTask.control = "STOP"
    m.canvas.visible = false
    onHintInterval()
    requireCheck(m.hintTask.control = "STOP" and not m.cooling, "no hint while hidden")
    m.canvas.visible = true
    m.worker = {}
    hintAvailable()
    requireCheck(m.hintTask.control = "STOP", "no hint with an existing link")
    m.worker = invalid
    onKeyEvent("OK", true)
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
    requireCheck(m.hintTask.control = "STOP" and m.hintTask.pin = invalid, "availability pauses while entering digits")
    m.hintTask.control = "STOP"
    onKeyEvent("back", true)
    requireCheck(len(m.pinText) = 7 and m.keyIndex = 10, "Back returns to the last digit including zero")
    onKeyEvent("right", true)
    onKeyEvent("OK", true)
    requireCheck(m.mode = "entry" and m.entryNote.text <> "", "incomplete input stays on the keypad")

    m.worker = fixtureLink()
    resetView("pairing", "PAIRING")
    onDelivery(packet({state: "closed", reason: "code"}))
    requireCheck(m.mode = "entry" and m.entryNote.text <> "" and m.pinText = "", "rejected manual code stays in manual mode with a blank input")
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

    requireCheck(m.hintTask.closing, "manual pairing keeps availability paused")
    m.hintTask.control = "STOP"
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
    requireCheck(m.displayHold.disableScreenSaver, "active card requests a screen hold")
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
    requireCheck(not m.displayHold.disableScreenSaver, "clear releases the screen hold")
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
    checkCampaign()
    checkEventsSample()
    m.worker = invalid
    hintAvailable()
    requireCheck(m.hintTask.control = "STOP", "no availability while connected")
    m.worker = fixtureLink()
    onDelivery(packet({state: "closed", reason: "expired"}))
    requireCheck(m.mode = "home" and m.hintTask.control = "RUN", "an ended session resumes automatic connection after the interval")
    onKeyEvent("back", true)
    onOffer(packet({state: "connect"}))
    requireCheck(m.hintTask.closing and m.hintInterval.control = "stop" and m.top.exitRequested, "exit cancels hint and timer")
    m.top.exitRequested = false
    m.cooling = false
    openHome("")
    onOffer(packet({state: "connect"}))
    onKeyEvent("back", true)
    requireCheck(m.mode = "leaving" and m.worker.closing and m.exitLimit.control = "start", "Back closes the promoted Task")
    onDelivery(packet({state: "closed", reason: "left"}))
    requireCheck(m.top.exitRequested and m.worker = invalid, "close finishes after the leave request")
    m.worker = fixtureLink()
    m.top.exitRequested = false
    resetView("ready", "")
    onDelivery(packet({state: "show", revision: 23, frame: sampleEventsFixture(), page: 0}))
    requireCheck(m.mode = "show" and m.eventTimer.control = "start" and m.displayHold.disableScreenSaver, "Events overview active before disconnect")
    onKeyEvent("back", true)
    onEventCycle()
    requireCheck(m.mode = "leaving" and m.worker.closing and m.eventTimer.control = "stop" and not m.displayHold.disableScreenSaver, "Back during rotation disconnects and releases the screen")
    if not m.failed then print "PASS complete"
end sub
