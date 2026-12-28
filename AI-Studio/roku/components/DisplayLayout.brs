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

' A single order and palette follow each appointment across all four views.
function eventInk(i as integer) as string
    if i = 1 then return m.amber
    if i = 2 then return "0xCBB6FFFF"
    return m.ice
end function

sub eventPanel(i as integer, x, y, w, h)
    headings = ["Up next", "Later", "After that"]
    edges = ["0x32899BFF", "0x685A40FF", "0x504873FF"]
    fills = ["0x092A40FF", "0x182431FF", "0x111F37FF"]
    ink = eventInk(i)
    ' Both labels sit outside the exact native rectangle they describe.
    panel(m.hud, x, y - 43, 10, 10, ink)
    hudText(headings[i], x + 28, y - 68, w - 298, 58, 37, ink)
    hudText(w.toStr() + " × " + h.toStr() + " px", x + w - 260, y - 68, 258, 58, 32, m.muted, "right")
    panel(m.hud, x, y, w, h, edges[i])
    panel(m.hud, x + 2, y + 2, w - 4, h - 4, fills[i])
    panel(m.hud, x, y, 82, 4, ink)
    panel(m.hud, x, y, 4, 26, ink)
    panel(m.hud, x + w - 38, y + h - 3, 38, 3, ink)
    panel(m.hud, x + w - 3, y + h - 24, 3, 24, ink)
end sub

' Each tick corresponds to one minute of duration on a one-hour scale.
sub eventRing(item as object, i as integer, cx, cy, radius)
    minutes = val(item.subtitle)
    for t = 0 to 59
        a = t * 6.2831853 / 60
        ink = "0x2A465CFF"
        if t < minutes then ink = eventInk(i)
        h = int(radius * 0.09)
        if t mod 5 = 0 then h = h * 2
        tick = panel(m.hud, cx + radius * sin(a) - 2, cy - radius * cos(a) - h / 2, 4, h, ink)
        tick.scaleRotateCenter = [2, h / 2]
        tick.rotation = -a
    end for
    hudText(item.subtitle, cx - 108, cy - 45, 216, 90, 46, m.paper, "center")
end sub

sub drawEventFocus(rows as object)
    eventPanel(0, 112, 278, 1024, 642)
    hudText(rows[0].title, 174, 369, 580, 184, 148, m.ice)
    eventRing(rows[0], 0, 938, 461, 134)
    panel(m.hud, 174, 656, 900, 2, "0x286077FF")
    panel(m.hud, 174, 655, 76, 4, m.ice)
    hudText(rows[0].lines[0], 174, 700, 900, 142, 92, m.paper)
    for i = 1 to 2
        y = 278 + (i - 1) * 372
        eventPanel(i, 1176, y, 632, 270)
        hudText(rows[i].title, 1216, y + 24, 328, 100, 72, eventInk(i))
        hudText(rows[i].subtitle, 1558, y + 34, 210, 80, 38, m.muted, "right")
        panel(m.hud, 1216, y + 138, 552, 1, m.rule)
        hudText(rows[i].lines[0], 1216, y + 158, 552, 82, 48, m.paper)
    end for
end sub

sub drawEventAgenda(rows as object)
    panel(m.hud, 133, 339, 3, 500, m.rule)
    for i = 0 to 2
        y = 258 + i * 250
        ink = eventInk(i)
        panel(m.hud, 119, y + 66, 31, 31, ink)
        panel(m.hud, 122, y + 69, 25, 25, "0x031220FF")
        panel(m.hud, 129, y + 76, 11, 11, ink)
        panel(m.hud, 150, y + 80, 32, 3, ink)
        eventPanel(i, 182, y, 1626, 162)
        hudText(rows[i].title, 228, y + 21, 345, 120, 74, ink)
        panel(m.hud, 600, y + 33, 2, 96, m.rule)
        hudText(rows[i].lines[0], 653, y + 24, 814, 114, 62, m.paper)
        hudText(rows[i].subtitle, 1510, y + 36, 244, 90, 48, ink, "right")
    end for
end sub

sub drawEventWide(rows as object)
    eventPanel(0, 112, 278, 1696, 312)
    hudText(rows[0].title, 166, 307, 536, 156, 130, m.ice)
    hudText(rows[0].subtitle, 170, 476, 234, 80, 48, m.paper)
    ' Twelve five-minute divisions, with the first half lit for 30 minutes.
    for t = 0 to 11
        ink = m.rule
        if t < 6 then ink = m.ice
        panel(m.hud, 416 + 22 * t, 511, 16, 10, ink)
    end for
    panel(m.hud, 730, 329, 2, 210, m.rule)
    hudText(rows[0].lines[0], 786, 332, 966, 204, 100, m.paper)
    for i = 1 to 2
        x = 112 + (i - 1) * 864
        eventPanel(i, x, 686, 832, 234)
        hudText(rows[i].title, x + 42, 700, 438, 100, 74, eventInk(i))
        hudText(rows[i].subtitle, x + 518, 710, 272, 80, 40, m.muted, "right")
        panel(m.hud, x + 42, 804, 748, 1, m.rule)
        hudText(rows[i].lines[0], x + 42, 811, 748, 92, 56, m.paper)
    end for
end sub

sub drawEventColumns(rows as object)
    for i = 0 to 2
        x = 112 + 576 * i
        eventPanel(i, x, 278, 544, 642)
        hudText(rows[i].title, x + 22, 300, 500, 128, 91, eventInk(i), "center")
        eventRing(rows[i], i, x + 272, 568, 113)
        panel(m.hud, x + 50, 718, 444, 1, m.rule)
        hudText(rows[i].lines[0], x + 24, 735, 496, 154, 56, m.paper, "center", 2)
    end for
end sub

sub drawEventsSample(frame as object)
    if m.hud.getChildCount() > 0 then m.hud.removeChildrenIndex(m.hud.getChildCount(), 0)
    index = m.eventReview.index
    names = ["A  Focus", "B  Agenda", "C  Wide", "D  Columns"]
    panel(m.hud, 0, 0, 1920, 1080, "0x031220FF")
    panel(m.hud, 112, 87, 60, 54, m.ice)
    panel(m.hud, 116, 100, 52, 37, "0x031220FF")
    for x = 125 to 155 step 30
        panel(m.hud, x, 79, 5, 13, m.ice)
    end for
    panel(m.hud, 125, 110, 12, 12, m.ice)
    hudText(frame.title, 202, 64, 306, 100, 76, m.paper)
    panel(m.hud, 520, 85, 2, 58, m.rule)
    hudText(names[index], 562, 75, 456, 78, 48, m.ice)
    hudText(frame.subtitle, 1028, 75, 780, 78, 38, m.amber, "right")
    for i = 0 to 3
        ink = m.rule
        if index = i then ink = m.ice
        panel(m.hud, 112 + 428 * i, 177, 412, 4, ink)
    end for
    if index = 0
        drawEventFocus(frame.sections)
    else if index = 1
        drawEventAgenda(frame.sections)
    else if index = 2
        drawEventWide(frame.sections)
    else
        drawEventColumns(frame.sections)
    end if
    action = "OK   Hold   ·   24 s"
    if m.eventReview.held then action = "OK   Resume"
    hudText(action, 112, 955, 410, 60, 31, m.ice)
    hudText("Up / Down   Step", 552, 955, 390, 60, 31, m.muted)
    hudText("Right   Details", 972, 955, 350, 60, 31, m.muted, "center")
    hudText("Back   Disconnect", 1390, 955, 418, 60, 31, m.muted, "right")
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
