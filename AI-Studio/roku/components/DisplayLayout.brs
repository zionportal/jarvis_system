' 1920 x 1080 scene. All readable content stays inside the five-percent safe area.
function panel(parent as object, x, y, w, h, color) as object
    node = parent.createChild("Rectangle")
    node.translation = [x, y]
    node.width = w
    node.height = h
    node.color = color
    return node
end function

function caption(parent as object, value as string, x, y, w, h, face, color, align = "left" as string) as object
    node = parent.createChild("Label")
    node.translation = [x, y]
    node.width = w
    node.height = h
    node.font = face
    node.color = color
    node.horizAlign = align
    node.vertAlign = "center"
    node.wrap = (h = 0)
    node.text = value
    return node
end function

function paragraph(parent as object, value as string, x, y, w, face, color) as integer
    if value = "" then return 0
    label = caption(parent, value, x, y, w, 0, face, color)
    return int(label.localBoundingRect().height + 1)
end function

sub drawTrim()
    for x = 120 to 1800 step 120
        panel(m.trim, x, 155, 1, 804, "0x15476432")
    end for
    for y = 155 to 955 step 100
        panel(m.trim, 112, y, 1696, 1, "0x15476432")
    end for
    panel(m.trim, 112, 146, 1696, 2, m.rule)
    panel(m.trim, 112, 145, 120, 4, m.ice)
    panel(m.trim, 112, 959, 1696, 2, m.rule)
    panel(m.trim, 1764, 958, 44, 4, m.ice)
    ' AVA chevron
    for i = 0 to 1
        bar = panel(m.trim, 125 + i * 24, 78, 8, 46, m.ice)
        bar.scaleRotateCenter = [4, 23]
        bar.rotation = 0.52 * (2 * i - 1)
    end for
    panel(m.trim, 134, 108, 15, 5, m.ice)
    caption(m.trim, "A V A", 190, 67, 155, 68, m.title, m.paper)
    panel(m.trim, 350, 82, 2, 37, m.rule)
    caption(m.trim, "AI BOX    /    TV", 390, 67, 510, 68, m.meta, m.ice)
    m.status = caption(m.trim, "", 935, 66, 873, 68, m.meta, m.ice, "right")
    m.hint = caption(m.trim, "", 112, 965, 1300, 56, m.meta, m.muted)
    m.counter = caption(m.trim, "", 1430, 965, 378, 56, m.meta, m.ice, "right")
end sub

sub resetView(mode as string, status as string)
    stopEventCycle()
    m.eventReview = invalid
    m.reviewElapsed = invalid
    m.settled.control = "stop"
    if m.displayHold <> invalid then m.displayHold.disableScreenSaver = false
    m.mode = mode
    m.revision = -1
    m.pinText = ""
    m.digits = []
    m.keys = []
    m.entryNote = invalid
    m.homeTitle = invalid
    m.homeHelp = invalid
    m.hud = invalid
    m.reading = invalid
    if m.trim <> invalid then m.trim.visible = true
    m.book = invalid
    m.stops = [0]
    m.page = 0
    if m.body.getChildCount() > 0 then m.body.removeChildrenIndex(m.body.getChildCount(), 0)
    m.status.text = status
    m.hint.text = "Back     Disconnect"
    m.counter.text = ""
    m.canvas.visible = (mode <> "clear" and mode <> "leaving")
    if m.canvas.visible
        m.top.backgroundColor = "0x041424FF"
    else
        m.top.backgroundColor = "0x000000FF"
    end if
end sub

sub drawHome(reason as string)
    m.hint.text = "OK     Pair manually          Back     Exit"
    m.homeTitle = caption(m.body, "", 166, 319, 990, 104, m.display, m.paper)
    panel(m.body, 166, 444, 116, 4, m.ice)
    m.homeHelp = caption(m.body, "", 166, 494, 880, 0, m.normal, m.muted)
    drawDial(m.body, 1410, 549, 286, "A V A")
    homePrompt(reason, "")
end sub

' Reuse the two labels on each check. Only manual pairing ever draws digits.
sub homePrompt(state as string, phrase as string)
    m.homeTitle.color = m.paper
    m.homeTitle.text = "Waiting for laptop"
    m.status.text = "STANDBY"
    if state = "match"
        m.status.text = "MATCH ON LAPTOP"
        m.homeTitle.color = m.ice
        m.homeTitle.text = phrase
        m.homeHelp.text = "On the laptop, open Settings > Screens in AI BOX. Approve this TV only if the words match."
    else if state = "remembered"
        m.status.text = "TV REMEMBERED"
        m.homeHelp.text = "Open AI BOX on the laptop to reconnect automatically. If paused, choose Reconnect in Settings > Screens."
    else if state = "offline"
        m.status.text = "RETRYING"
        m.homeTitle.text = "Check your connection"
        m.homeHelp.text = "Check the TV's Wi-Fi. AVA will try again automatically."
    else if state = "manual"
        m.homeHelp.text = "Open AI BOX on the laptop. If this TV doesn't connect, press OK to pair manually."
    else
        m.homeHelp.text = "Open AI BOX on the laptop. Leave this screen open while AVA checks for a connection."
    end if
end sub

sub drawKeypad()
    m.hint.text = "Arrows     Choose a key          OK     Select          Back     Delete or return"
    caption(m.body, "Enter a code", 164, 240, 875, 104, m.display, m.paper)
    paragraph(m.body, "On the laptop, open Settings > Screens > TV above. Choose Use a code instead or Pair Roku TV.", 166, 354, 870, m.normal, m.muted)
    caption(m.body, "8 DIGITS   /   VALID FOR 3 MINUTES", 166, 525, 790, 60, m.meta, m.ice)
    for i = 0 to 7
        x = 166 + 88 * i + 30 * int(i / 4)
        panel(m.body, x, 603, 78, 102, "0x0A3045FF")
        rule = panel(m.body, x, 701, 78, 4, m.rule)
        digit = caption(m.body, "", x, 602, 78, 100, m.title, m.paper, "center")
        m.digits.push({digit: digit, rule: rule})
    end for
    m.entryNote = caption(m.body, "", 166, 744, 876, 0, m.normal, m.amber)
    symbols = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Delete", "0", "Pair"]
    for i = 0 to 11
        x = 1102 + 210 * (i mod 3)
        y = 266 + 146 * int(i / 3)
        edge = panel(m.body, x, y, 194, 130, m.rule)
        tile = panel(m.body, x + 2, y + 2, 190, 126, "0x0A2C40FF")
        face = m.title
        if i = 9 or i = 11 then face = m.strong
        label = caption(m.body, symbols[i], x, y, 194, 130, face, m.paper, "center")
        m.keys.push({edge: edge, tile: tile, label: label, text: symbols[i]})
    end for
end sub

' OK can surface connection status on a cleared TV without restoring past content.
' Keep the transport revision and any in-flight render acknowledgment intact.
sub showIdleStatus()
    if m.mode <> "ready" and m.mode <> "clear" then return
    if m.body.getChildCount() > 0 then m.body.removeChildrenIndex(m.body.getChildCount(), 0)
    m.canvas.visible = true
    m.top.backgroundColor = "0x041424FF"
    m.status.text = "CONNECTED    /    TV ABOVE"
    m.hint.text = "OK     Dark screen          Back     Disconnect"
    m.counter.text = ""
    drawStandby("TV connected", "On the laptop, open a view and say or type “Move this up”. Confirm sharing there.", "")
end sub

sub toggleIdleStatus()
    if m.canvas.visible
        m.canvas.visible = false
        m.top.backgroundColor = "0x000000FF"
    else
        showIdleStatus()
    end if
end sub

sub updateKeypad()
    for i = 0 to 7
        slot = m.digits[i]
        slot.digit.text = mid(m.pinText, i + 1, 1)
        slot.rule.color = m.rule
        if i = len(m.pinText) then slot.rule.color = m.ice
    end for
    for i = 0 to 11
        item = m.keys[i]
        if i = m.keyIndex
            item.edge.color = "0xC6FFFFFF"
            item.tile.color = m.ice
            item.label.color = "0x032433FF"
        else
            item.edge.color = m.rule
            item.tile.color = "0x0A2C40FF"
            item.label.color = m.paper
            if i = 11 and len(m.pinText) = 8 then item.label.color = m.ice
        end if
    end for
end sub

' Concentric instrument marks are decorative. No simulated activity or signal values.
sub drawDial(parent as object, cx, cy, radius, centerText as string)
    for ring = 1 to 2
        for i = 0 to 47
            a = i * 6.2831853 / 48
            distance = radius * (0.55 + ring * 0.2)
            w = 3
            h = 9
            color = m.rule
            if ring = 2 then color = "0x42BFD6FF"
            if i mod 6 = 0
                h = 22
                w = 5
                color = m.ice
            end if
            mark = panel(parent, cx + distance * sin(a) - w / 2, cy - distance * cos(a) - h / 2, w, h, color)
            mark.scaleRotateCenter = [w / 2, h / 2]
            mark.rotation = -a
        end for
    end for
    caption(parent, centerText, cx - radius, cy - 42, radius * 2, 84, m.title, m.ice, "center")
end sub

sub drawStandby(heading as string, note as string, verify as string)
    caption(m.body, heading, 166, 298, 990, 104, m.display, m.paper)
    paragraph(m.body, note, 166, 445, 840, m.normal, m.muted)
    if verify <> ""
        for i = 0 to 3
            x = 166 + i * 138
            panel(m.body, x, 606, 119, 136, "0x0D3A51FF")
            panel(m.body, x, 739, 119, 3, m.ice)
            caption(m.body, mid(verify, i + 1, 1), x, 604, 119, 136, m.display, m.paper, "center")
        end for
    end if
    drawDial(m.body, 1410, 549, 286, "A V A")
end sub

function workCard(frame as object, index as integer, x, y, width) as integer
    section = frame.sections[index]
    card = m.book.createChild("Group")
    card.translation = [x, y]
    color = "0x081F32FF"
    edge = m.rule
    if index = 0
        color = "0x0B2D41FF"
        edge = m.ice
    end if
    backing = panel(card, 0, 0, width, 1, color)
    accent = panel(card, 0, 0, 5, 1, edge)
    leftInset = 36
    hasDial = (index = 0 and frame.kind = "radar")
    if hasDial then leftInset = 386
    textWidth = width - leftInset - 36
    headingColor = m.paper
    if index = 0 and (frame.kind = "day" or frame.kind = "income") then headingColor = m.amber
    topY = 23
    topY = topY + paragraph(card, section.title, leftInset, topY, textWidth, m.strong, headingColor) + 8
    if section.subtitle <> invalid
        topY = topY + paragraph(card, section.subtitle, leftInset, topY, textWidth, m.meta, m.ice) + 12
    end if
    for each part in section.lines
        topY = topY + paragraph(card, part, leftInset, topY, textWidth, m.normal, m.paper) + 8
    end for
    topY = topY + 17
    if hasDial
        if topY < 342 then topY = 342
        drawDial(card, 190, int(topY / 2), 148, "RADAR")
    end if
    backing.height = topY
    accent.height = topY
    return topY
end function

sub addReadingStops(y as integer, rowHeight as integer)
    startY = m.stops[m.stops.count() - 1]
    if y + rowHeight <= startY + m.viewHeight then return
    ' Keep ordinary rows intact. For oversized messages overlap a line at each break.
    if rowHeight <= m.viewHeight and y > startY
        m.stops.push(y)
    else
        while y + rowHeight > startY + m.viewHeight
            startY = startY + m.viewHeight - 80
            m.stops.push(startY)
        end while
    end if
end sub

sub drawWork(frame as object, requested as integer)
    viewport = m.body.createChild("Group")
    m.reading = viewport
    viewport.translation = [112, 170]
    m.viewHeight = 768
    viewport.clippingRect = [0, 0, 1696, m.viewHeight]
    m.book = viewport.createChild("Group")
    y = paragraph(m.book, frame.title, 0, 0, 1696, m.title, m.paper) + 12
    if frame.subtitle <> invalid
        y = y + paragraph(m.book, frame.subtitle, 0, y, 1696, m.normal, m.muted) + 8
    end if
    y = y + 14
    addReadingStops(0, y)
    count = frame.sections.count()
    i = 0
    while i < count
        wide = (i = 0 and (count mod 2 = 1 or frame.kind = "radar"))
        if wide or i = count - 1
            rowHeight = workCard(frame, i, 0, y, 1696)
            i = i + 1
        else
            rowHeight = workCard(frame, i, 0, y, 836)
            otherHeight = workCard(frame, i + 1, 860, y, 836)
            if otherHeight > rowHeight then rowHeight = otherHeight
            i = i + 2
        end if
        addReadingStops(y, rowHeight)
        y = y + 21 + rowHeight
    end while
    ' The same text stays accessible on the reading pages behind the overview.
    if frame.kind = "campaign"
        board = campaignBoard(frame)
        if board <> invalid then drawCampaign(frame, board)
    else if frame.kind = "calendar"
        if eventsSample(frame)
            m.hud = m.body.createChild("Group")
            m.eventReview = {frame: frame, index: 0, held: false}
        end if
    end if
    goToPage(requested)
end sub

' Narrow design review only. Every other calendar keeps the ordinary reader.
' The transport already checked heading, array and line types.
function eventsSample(frame as object) as boolean
    if frame.count() <> 4 or frame.kind <> "calendar" or frame.title <> "Events" then return false
    if frame.subtitle <> "Sample data · Design review" or frame.sections.count() <> 3 then return false
    times = ["2:30 PM", "3:45 PM", "5:00 PM"]
    lengths = ["30 min", "45 min", "30 min"]
    names = ["Content planning", "Review the campaign", "Record the podcast"]
    for i = 0 to 2
        item = frame.sections[i]
        if item.count() <> 3 or item.title <> times[i] or item.subtitle <> lengths[i] then return false
        if item.lines.count() <> 1 or item.lines[0] <> names[i] then return false
    end for
    return true
end function

' Same sample palette and day as the tablet. All sizes refer to the outer
' native rectangle, including its border, in the 1920 x 1080 design space.
function eventInk(i as integer) as string
    if i = 1 then return "0xFFD18AFF"
    if i = 2 then return "0xC3B6FFFF"
    return "0x79F6FFFF"
end function

sub eventPanel(x, y, w, h, fill)
    hudText(w.toStr() + " × " + h.toStr() + " px", x, y - 42, 216, 38, 27, m.muted, "left", 1, true)
    panel(m.hud, x + 226, y - 23, w - 226, 1, m.rule)
    panel(m.hud, x, y, w, h, "0x28637AFF")
    panel(m.hud, x + 2, y + 2, w - 4, h - 4, fill)
end sub

' Trim the native square edges after painting the image or tinted fill.
sub eventCorners(x, y, w, h)
    for dx = 0 to 1
        for dy = 0 to 1
            cx = x + dx * (w - 16)
            cy = y + dy * (h - 16)
            for cut = 0 to 12 step 4
                panel(m.hud, cx + dx * cut, cy + 12 * dy + (1 - 2 * dy) * cut, 16 - cut, 4, "0x041626FF")
            end for
            bar = panel(m.hud, cx - 3, cy + 7, 22, 2, "0x327990FF")
            bar.scaleRotateCenter = [11, 1]
            bar.rotation = 0.785398 * (1 - 2 * dx) * (1 - 2 * dy)
        end for
    end for
end sub

sub eventListHeading(value as string, x, y)
    for line = 0 to 2
        panel(m.hud, x, y + 10 + 10 * line, 5, 3, m.ice)
        panel(m.hud, x + 10, y + 10 + 10 * line, 19, 3, m.ice)
    end for
    hudText(value, x + 46, y, 398, 44, 28, m.ice)
end sub

' Local assets have the tablet's bridge crop and text gradient baked in.
' A failed load leaves the dark card and complete appointment in place.
sub eventHero(item as object, wide as boolean)
    w = 1120
    h = 720
    uri = "pkg:/images/events.jpg"
    if wide
        w = 1712
        h = 532
        uri = "pkg:/images/events-wide.jpg"
    end if
    eventPanel(104, 226, w, h, "0x081F31FF")
    bridge = m.hud.createChild("Poster")
    bridge.translation = [106, 228]
    bridge.width = w - 4
    bridge.height = h - 4
    bridge.loadSync = true
    bridge.uri = uri
    if bridge.loadStatus = "failed" then bridge.visible = false
    eventCorners(104, 226, w, h)
    hudText("MONDAY, DECEMBER 28", 146, 255, 756, 51, 33, m.paper)
    y = 226 + h - 283
    accent = eventInk(1)
    panel(m.hud, 147, y + 8, 30, 28, accent)
    panel(m.hud, 150, y + 11, 24, 22, "0x081A2DFF")
    panel(m.hud, 149, y + 16, 26, 3, accent)
    for x = 154 to 168 step 14
        panel(m.hud, x, y + 4, 3, 9, accent)
        panel(m.hud, x, y + 23, 3, 4, accent)
    end for
    hudText("UP NEXT", 194, y, 348, 44, 28, accent)
    hudText(item.title, 143, y + 46, 590, 103, 98, m.paper)
    hudText(item.lines[0], 146, y + 154, 733, 58, 50, m.paper)
    hudText(int(val(item.subtitle)).toStr() + " minutes · Central time", 146, y + 215, 686, 45, 32, m.muted, "left", 1, true)
end sub

sub drawEventFocus(rows as object)
    eventHero(rows[0], false)
    eventPanel(1256, 226, 560, 720, "0x0A2335FF")
    eventCorners(1256, 226, 560, 720)
    eventListHeading("LATER TODAY", 1290, 254)
    for i = 1 to 2
        y = 367 + (i - 1) * 285
        hudText(rows[i].title, 1290, y, 490, 65, 54, eventInk(i))
        hudText(rows[i].lines[0], 1290, y + 68, 490, 52, 38, m.paper)
        hudText(rows[i].subtitle, 1290, y + 123, 490, 43, 32, m.muted, "left", 1, true)
    end for
    panel(m.hud, 1290, 589, 492, 1, m.rule)
    hudText("Central time", 1290, 873, 480, 46, 30, m.muted)
end sub

sub drawEventAgenda(rows as object)
    eventPanel(104, 226, 1712, 720, "0x0A2234FF")
    eventCorners(104, 226, 1712, 720)
    eventListHeading("EVENTS", 146, 254)
    hudText("CENTRAL", 1484, 254, 290, 44, 28, m.muted, "right")
    hudText("Monday, December 28", 146, 304, 1400, 69, 51, m.paper)
    total = 0
    for i = 0 to 2
        y = 462 + i * 157
        total = total + int(val(rows[i].subtitle))
        hudText(rows[i].title, 146, y - 41, 204, 82, 39, eventInk(i))
        panel(m.hud, 361, y - 36, 4, 72, eventInk(i))
        hudText(rows[i].lines[0], 401, y - 41, 1058, 82, 49, m.paper)
        hudText(rows[i].subtitle, 1482, y - 41, 292, 82, 37, m.muted, "right", 1, true)
        panel(m.hud, 146, y + 78, 1628, 1, m.rule)
    end for
    summary = rows.count().toStr() + " events · " + int(total / 60).toStr() + "h " + (total mod 60).toStr() + "m scheduled"
    hudText(summary, 146, 870, 1350, 54, 29, m.muted)
end sub

sub drawEventWide(rows as object)
    eventHero(rows[0], true)
    for i = 1 to 2
        x = 104 + (i - 1) * 872
        eventPanel(x, 810, 840, 136, "0x0A2335FF")
        eventCorners(x, 810, 840, 136)
        hudText(rows[i].title, x + 36, 837, 156, 82, 33, eventInk(i))
        panel(m.hud, x + 207, 845, 4, 66, eventInk(i))
        hudText(rows[i].lines[0], x + 238, 824, 570, 59, 40, m.paper)
        hudText(rows[i].subtitle, x + 238, 886, 570, 45, 31, m.muted, "left", 1, true)
    end for
end sub

' Sixty tangent segments make a one-hour arc around sixty minute marks.
sub eventRing(item as object, i as integer, cx, cy)
    minutes = int(val(item.subtitle))
    ink = eventInk(i)
    tracks = ["0x204C5CFF", "0x49463FFF", "0x3A415FFF"]
    ticks = ["0x327584FF", "0x79654AFF", "0x595E85FF"]
    for t = 0 to 59
        a = (t + 0.5) * 6.2831853 / 60
        stroke = tracks[i]
        if t < minutes then stroke = ink
        arc = panel(m.hud, cx + 154 * sin(a) - 9, cy - 154 * cos(a) - 5, 18, 10, stroke)
        arc.scaleRotateCenter = [9, 5]
        arc.rotation = -a
        a = t * 6.2831853 / 60
        stroke = ticks[i]
        w = 2
        h = 6
        if t mod 5 = 0
            stroke = ink
            w = 4
            h = 15
        end if
        tick = panel(m.hud, cx + 131 * sin(a) - w / 2, cy - 131 * cos(a) - h / 2, w, h, stroke)
        tick.scaleRotateCenter = [w / 2, h / 2]
        tick.rotation = -a
    end for
    hudText(minutes.toStr(), cx - 110, cy - 76, 220, 110, 106, ink, "center")
    hudText("MIN", cx - 84, cy + 37, 168, 45, 30, ink, "center")
end sub

sub drawEventColumns(rows as object)
    fills = ["0x0C2939FF", "0x19272FFF", "0x152641FF"]
    for i = 0 to 2
        x = 104 + 580 * i
        eventPanel(x, 226, 552, 720, fills[i])
        eventCorners(x, 226, 552, 720)
        eventRing(rows[i], i, x + 276, 483)
        hudText(rows[i].title, x + 24, 684, 504, 93, 79, m.paper, "center")
        hudText(rows[i].lines[0], x + 19, 786, 514, 58, 40, eventInk(i), "center")
        ' All three starts and finishes in the exact sample are afternoon times.
        finish = int(val(rows[i].title)) * 60 + int(val(mid(rows[i].title, 3, 2))) + int(val(rows[i].subtitle))
        minuteText = (finish mod 60).toStr()
        if len(minuteText) < 2 then minuteText = "0" + minuteText
        untilText = int(finish / 60).toStr() + ":" + minuteText + " PM"
        hudText("Ends " + untilText + " · Central", x + 18, 851, 516, 46, 28, m.muted, "center", 1, true)
    end for
end sub

sub drawEventsSample(frame as object)
    if m.hud.getChildCount() > 0 then m.hud.removeChildrenIndex(m.hud.getChildCount(), 0)
    index = m.eventReview.index
    names = ["A · Focus", "B · Agenda", "C · Wide", "D · Columns"]
    panel(m.hud, 0, 0, 1920, 1080, "0x041626FF")
    for i = 0 to 1
        bar = panel(m.hud, 113 + i * 17, 62, 6, 36, m.ice)
        bar.scaleRotateCenter = [3, 18]
        bar.rotation = 0.52 * (2 * i - 1)
    end for
    panel(m.hud, 118, 86, 12, 4, m.ice)
    hudText("A V A", 164, 54, 112, 52, 38, m.paper)
    panel(m.hud, 287, 65, 2, 30, m.rule)
    hudText("AI STUDIO", 315, 54, 312, 52, 28, m.ice)
    hudText("MON, DEC 28    /    CENTRAL", 1090, 54, 726, 52, 28, m.paper, "right")
    hudText(frame.title, 104, 111, 179, 66, 53, m.paper)
    panel(m.hud, 299, 118, 392, 52, "0x836441FF")
    panel(m.hud, 300, 119, 390, 50, "0x21252AFF")
    hudText(frame.subtitle, 307, 119, 376, 50, 27, eventInk(1), "center")
    panel(m.hud, 736, 111, 762, 66, m.rule)
    panel(m.hud, 737, 112, 760, 64, "0x071D2FFF")
    for i = 0 to 3
        x = 737 + 190 * i
        ink = m.muted
        if index = i
            ink = m.ice
            panel(m.hud, x + 3, 115, 184, 58, "0x104356FF")
            panel(m.hud, x + 3, 170, 184, 3, m.ice)
        end if
        hudText(names[i], x + 5, 115, 180, 56, 30, ink, "center")
    end for
    action = "OK   Hold   ·   24 s"
    if m.eventReview.held then action = "OK   Resume"
    panel(m.hud, 1520, 111, 296, 66, "0x8B693CFF")
    panel(m.hud, 1521, 112, 294, 64, "0x1C2427FF")
    hudText(action, 1529, 112, 278, 64, 30, eventInk(1), "center")
    if index = 0
        drawEventFocus(frame.sections)
    else if index = 1
        drawEventAgenda(frame.sections)
    else if index = 2
        drawEventWide(frame.sections)
    else
        drawEventColumns(frame.sections)
    end if
    hudText("Up / Down   Step", 104, 964, 492, 57, 32, m.muted)
    hudText("Right   Details", 714, 964, 492, 57, 32, m.muted, "center")
    hudText("Back   Disconnect", 1324, 964, 492, 57, 32, m.muted, "right")
end sub

sub goToPage(requested as integer)
    pages = m.stops.count()
    if m.hud <> invalid then pages = pages + 1
    if requested < 0 then requested = 0
    if requested >= pages then requested = pages - 1
    m.page = requested
    if m.hud <> invalid
        m.hud.visible = (requested = 0)
        m.reading.visible = (requested > 0)
        m.trim.visible = (requested > 0)
        if m.eventReview <> invalid then refreshEventReview()
        if requested = 0 then return
    end if
    if pages > 1
        m.hint.text = "Left / Right     Change page          Back     Disconnect"
        m.counter.text = (requested + 1).toStr() + "   /   " + pages.toStr()
    end if
    if m.hud <> invalid then requested = requested - 1
    m.book.translation = [0, -m.stops[requested]]
end sub

' Only the six-section rankings view has this visual contract. The transport
' has already checked types and overall limits. Anything else remains readable.
function boardPair(value as string) as dynamic
    divider = " · "
    k = instr(1, value, divider)
    if k < 2 or k + len(divider) > len(value) then return invalid
    return [left(value, k - 1), mid(value, k + len(divider))]
end function

function campaignBoard(frame as object) as dynamic
    sections = frame.sections
    if sections.count() <> 6 or frame.title = "" or frame.subtitle = invalid or frame.subtitle = "" then return invalid
    if len(frame.subtitle) > 120 then return invalid
    for each part in sections
        if part.lines.count() = 0 or part.lines.count() > 12 then return invalid
        for each lineText in part.lines
            if lineText = "" then return invalid
        end for
    end for
    headings = ["Keyword watch", "Rank history", "Who’s ahead", "Next move", "Media status"]
    for i = 0 to 4
        if sections[i+1].title <> headings[i] then return invalid
    end for
    focus = sections[0]
    if focus.title = "" or focus.subtitle = invalid or focus.subtitle = "" then return invalid
    if len(focus.title) > 90 or len(focus.subtitle) > 100 then return invalid
    if focus.lines.count() < 3 or focus.lines.count() > 4 then return invalid
    if focus.lines.count() = 4
        if len(focus.lines[3]) > 120 then return invalid
    end if
    if sections[1].lines.count() > 4 or sections[3].lines.count() > 3 then return invalid
    if sections[4].lines.count() > 2 or len(sections[4].lines[0]) > 100 or sections[5].lines.count() <> 3 then return invalid
    if sections[4].subtitle <> "Top 3 plan" and sections[4].subtitle <> "Content plan" then return invalid
    rankPattern = createObject("roRegex", "^#[1-9][0-9]{0,3}$", "")
    reading = createObject("roRegex", "^(#[1-9][0-9]{0,3}|Outside first [1-9][0-9]{0,3}|No position recorded|Market mismatch)$", "")
    change = createObject("roRegex", "^((Up|Down) [1-9][0-9]{0,3}|Unchanged|Sources disagree|No comparison)$", "")
    day = createObject("roRegex", "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$", "")
    mediaState = createObject("roRegex", "^(Ready|Draft|Planned|Not set)$", "")
    if not reading.isMatch(focus.lines[0]) or not change.isMatch(focus.lines[1]) then return invalid
    if focus.lines[2] <> "No reading"
        source = boardPair(focus.lines[2])
        if source = invalid then return invalid
        if source[0] <> "SerpClean" and source[0] <> "SerpApi" and source[0] <> "Manual" then return invalid
        if not day.isMatch(source[1]) then return invalid
    end if
    if sections[4].lines.count() = 2
        stepInfo = boardPair(sections[4].lines[1])
        if stepInfo = invalid then return invalid
        if not mediaState.isMatch(stepInfo[0]) and stepInfo[0] <> "Open" and stepInfo[0] <> "Done" then return invalid
        if stepInfo[1] <> "Unscheduled" and not day.isMatch(stepInfo[1]) then return invalid
    end if

    board = {watch: [], history: [], ahead: [], media: []}
    for each value in sections[1].lines
        item = boardPair(value)
        if item = invalid then return invalid
        if not rankPattern.isMatch(item[0]) and item[0] <> "—" and item[0] <> "Conflict" then return invalid
        if len(item[1]) > 90 then return invalid
        board.watch.push(item)
    end for
    expected = "—"
    if rankPattern.isMatch(focus.lines[0]) then expected = focus.lines[0]
    if focus.lines[1] = "Sources disagree" then expected = "Conflict"
    if board.watch[0][0] <> expected or board.watch[0][1] <> focus.title then return invalid
    if sections[2].lines[0] = "No comparable history"
        if sections[2].lines.count() <> 1 then return invalid
    else
        if not rankPattern.isMatch(expected) then return invalid
        previous = ""
        for each value in sections[2].lines
            item = boardPair(value)
            if item = invalid then return invalid
            if not day.isMatch(item[0]) or not rankPattern.isMatch(item[1]) or item[0] <= previous then return invalid
            board.history.push({day: item[0], rank: int(val(mid(item[1], 2)))})
            previous = item[0]
        end for
        if item[1] <> expected then return invalid
    end if
    for each value in sections[3].lines
        item = boardPair(value)
        if item = invalid
            if sections[3].lines.count() <> 1 or len(value) > 120 or left(value, 1) = "#" then return invalid
        else
            if not rankPattern.isMatch(item[0]) or len(item[1]) > 100 then return invalid
            board.ahead.push(item)
        end if
    end for
    formats = ["Article", "Voice-over", "Short video"]
    for i = 0 to 2
        item = boardPair(sections[5].lines[i])
        if item = invalid then return invalid
        if item[0] <> formats[i] or not mediaState.isMatch(item[1]) then return invalid
        board.media.push(item)
    end for
    return board
end function

' Match cap heights at TV distance without changing a shared system font.
' Every field has its own fixed box. The ordinary pages retain the full strings.
sub hudText(value as string, x, y, w, h, lineHeight, color, align = "left" as string, lines = 1 as integer, regular = false as boolean)
    face = m.strong
    if lineHeight > 37 then face = m.title
    if lineHeight > 52 then face = m.display
    if regular then face = m.normal
    label = caption(m.hud, value, x, y, 0, 0, face, color, align)
    label.wrap = false
    measured = label.localBoundingRect()
    natural = measured.height
    if natural <= 0 then natural = 40
    factor = lineHeight / natural
    if measured.width <> invalid
        ' Allow room for word breaks. Keep the watch readable rather than
        ' shrinking a long phrase to the width of a short keyword.
        room = w * lines
        if lines > 1 then room = room * 0.82
        if measured.width * factor > room
            minimum = factor * 0.8
            if lines > 1
                minimum = factor * 0.86
                if lineHeight < 32 then minimum = factor
            end if
            factor = room / measured.width
            if factor < minimum then factor = minimum
            if measured.width * factor > room + 1 and len(value) > 20
                limit = int(len(value) * room / (measured.width * factor)) - 2
                if limit < 3 then limit = 3
                cut = limit
                while cut > limit * 0.7 and mid(value, cut + 1, 1) <> " "
                    cut = cut - 1
                end while
                if cut <= limit * 0.7 then cut = limit
                label.text = left(value, cut).trim() + "…"
            end if
        end if
    end if
    label.scaleRotateCenter = [0, 0]
    label.scale = [factor, factor]
    label.width = int(w / factor)
    label.height = int(h / factor)
    label.wrap = (lines > 1)
    label.maxLines = lines
end sub

sub drawWatch(rows as object)
    hudText("KEYWORD WATCH", 100, 134, 380, 54, 34, m.paper)
    for i = 0 to rows.count() - 1
        row = rows[i]
        y = 197 + i * 60
        ink = m.paper
        if i = 0
            panel(m.hud, 93, y, 394, 57, "0x0B6279B8")
            panel(m.hud, 93, y, 5, 57, m.ice)
            ink = m.ice
        else
            panel(m.hud, 100, y, 380, 1, m.rule)
        end if
        scoreWidth = 80
        if len(row[0]) > 3 then scoreWidth = 105
        if row[0] = "Conflict" then scoreWidth = 119
        hudText(row[1], 106, y, 364 - scoreWidth, 57, 28, m.paper, "left", 2)
        if row[0] = "Conflict" or row[0] = "—" then ink = m.amber
        hudText(row[0], 480 - scoreWidth, y, scoreWidth, 57, 34, ink, "right")
    end for
end sub

sub drawRankHistory(history as object)
    hudText("RANK HISTORY", 100, 462, 380, 54, 34, m.paper)
    last = history.count() - 1
    if last < 1
        note = "No comparable history"
        if last = 0 then note = history[0].day + " · #" + history[0].rank.toStr()
        hudText(note, 100, 555, 380, 145, 33, m.muted, "center", 2)
        return
    end if

    best = history[0].rank
    worst = best
    for each sample in history
        if sample.rank < best then best = sample.rank
        if sample.rank > worst then worst = sample.rank
    end for
    ' Equal steps denote successive comparable observations. A lower rank is higher.
    for i = 0 to 4
        panel(m.hud, 104, 561 + 31 * i, 372, 1, m.rule)
    end for
    for i = 0 to last
        x = 114 + 352 * i / last
        y = 623
        if worst > best then y = 561 + 124 * (history[i].rank - best) / (worst - best)
        if i > 0
            dx = x - prevX
            dy = y - prevY
            segment = panel(m.hud, prevX, prevY - 2, sqr(dx * dx + dy * dy), 4, m.ice)
            segment.scaleRotateCenter = [0, 2]
            segment.rotation = -atn(dy / dx)
        end if
        panel(m.hud, x - 4, y - 4, 8, 8, m.paper)
        prevX = x
        prevY = y
    end for
    hudText("#" + history[0].rank.toStr(), 101, 521, 175, 36, 30, m.ice)
    hudText("#" + history[last].rank.toStr(), 304, 521, 175, 36, 30, m.ice, "right")
    hudText(history[0].day, 100, 696, 186, 48, 28, m.muted, "left", 1, true)
    hudText(history[last].day, 294, 696, 186, 48, 28, m.muted, "right", 1, true)
end sub

sub drawRankFocus(frame as object)
    focus = frame.sections[0]
    hudText(frame.title, 320, 54, 698, 49, 46, m.paper)
    hudText(focus.subtitle, 1040, 54, 560, 49, 38, m.paper, "left", 1, true)
    hudText("Details  >", 1620, 54, 200, 49, 30, m.ice, "right")
    if len(focus.title) <= 29
        hudText(focus.title, 548, 146, 824, 75, 60, m.paper)
    else
        hudText(focus.title, 548, 146, 824, 75, 36, m.paper, "left", 2)
    end if

    reading = focus.lines[0]
    movement = focus.lines[1]
    if left(reading, 1) = "#"
        height = 114
        if len(reading) > 3 then height = 86
        ink = m.paper
        if movement = "Sources disagree" then ink = m.amber
        hudText(reading, 634, 359, 212, 118, height, ink, "center")
    else
        hudText(reading, 640, 378, 200, 92, 34, m.amber, "center", 2)
    end if
    ink = m.muted
    if left(movement, 3) = "Up " then ink = "0x61FFCAFF"
    if left(movement, 5) = "Down " or movement = "Sources disagree" then ink = m.amber
    if len(movement) <= 9
        hudText(movement, 644, 490, 192, 51, 45, ink, "center")
    else
        hudText(movement, 650, 484, 180, 62, 29, ink, "center", 2)
    end if

    panel(m.hud, 930, 284, 446, 150, "0x00131FE8")
    hudText(frame.subtitle, 946, 290, 414, 138, 33, m.paper, "left", 4)
    if frame.sections[4].subtitle = "Top 3 plan"
        panel(m.hud, 930, 446, 285, 67, "0x15140EF0")
        panel(m.hud, 930, 446, 5, 67, m.amber)
        hudText("Top 3 target", 945, 446, 255, 67, 40, m.amber, "center")
    end if
    hudText(focus.lines[2], 544, 641, 832, 42, 32, m.paper)
    if focus.lines.count() = 4 then hudText(focus.lines[3], 544, 684, 832, 60, 29, m.amber, "left", 2)
end sub

sub drawRankPlan(frame as object, board as object)
    hudText("WHO’S AHEAD", 1440, 134, 380, 54, 34, m.paper)
    if board.ahead.count() = 0
        hudText(frame.sections[3].lines[0], 1440, 213, 380, 200, 32, m.muted, "left", 5)
    else
        for i = 0 to board.ahead.count() - 1
            row = board.ahead[i]
            y = 197 + i * 79
            if i > 0 then panel(m.hud, 1440, y, 380, 1, m.rule)
            hudText(row[0], 1440, y, 84, 77, 38, m.ice)
            hudText(row[1], 1532, y, 288, 77, 34, m.paper, "left", 2)
        end for
    end if
    hudText("NEXT MOVE", 1440, 462, 380, 54, 34, m.amber)
    nextStep = frame.sections[4].lines
    hudText(nextStep[0], 1440, 527, 380, 152, 37, m.paper, "left", 4)
    if nextStep.count() = 2
        panel(m.hud, 1440, 683, 380, 1, "0x7C6238FF")
        hudText(nextStep[1], 1440, 688, 380, 62, 30, m.amber, "left", 2)
    end if

    for i = 0 to 2
        x = 80 + i * 594
        item = board.media[i]
        ink = m.muted
        if item[1] = "Ready" then ink = "0x61FFCAFF"
        if item[1] = "Draft" then ink = m.amber
        if item[1] = "Planned" then ink = m.ice
        hudText(ucase(item[0]), x + 76, 780, 218, 72, 32, m.paper)
        hudText(item[1], x + 302, 780, 250, 72, 32, ink, "right")
    end for
end sub

sub drawCampaign(frame as object, board as object)
    m.hud = m.body.createChild("Group")
    backdrop = m.hud.createChild("Poster")
    backdrop.width = 1920
    backdrop.height = 1080
    backdrop.loadSync = true
    backdrop.uri = "pkg:/images/campaign.jpg"
    if backdrop.loadStatus = "failed"
        m.hud.visible = false
        m.hud = invalid
        return
    end if
    drawRankFocus(frame)
    drawWatch(board.watch)
    drawRankHistory(board.history)
    drawRankPlan(frame, board)
end sub
