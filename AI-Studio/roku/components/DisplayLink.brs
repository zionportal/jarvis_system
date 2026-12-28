' One long-lived Task owns the grant. No grant ever becomes a SceneGraph field.
sub init()
    m.top.functionName = "runLink"
end sub

' Only the device ticket survives this Task. The PIN and access stay out of the registry.
sub sendAvailability()
    m.port = createObject("roMessagePort")
    m.top.observeField("closing", m.port)
    section = createObject("roRegistrySection", "AvaDisplay")
    request = homeRequest(section)
    if not m.top.closing
        ' Allow the relay's 6.5 seconds plus transit. Only the scene timer retries.
        reply = sendDisplay(request, 7500)
        offer = homeOffer(reply.data)
        if offer <> invalid
            if not m.top.closing
                saved = saveTicket(section, request.ticket, reply.data.ticket)
                if not saved and offer.state <> "connect" then offer = {state: "manual"}
            end if
            if offer.state = "connect"
                grant = reply.data.access
                reply = invalid
                m.top.observeField("accepted", m.port)
                reason = runSession(grant, "")
                grant = ""
                m.top.unobserveField("accepted")
                m.top.delivery = {state: "closed", reason: reason}
            else if not m.top.closing
                m.top.offer = offer
            end if
        else if not m.top.closing
            ' Withdraw old words. A legacy server or off-home response still supports codes.
            if reply.status = 0 or reply.status >= 500
                m.top.offer = {state: "offline"}
            else
                m.top.offer = {state: "manual"}
            end if
        end if
    end if
    m.top.unobserveField("closing")
end sub

sub runLink()
    m.port = createObject("roMessagePort")
    m.top.observeField("closing", m.port)
    m.top.observeField("accepted", m.port)
    pin = m.top.pin
    m.top.pin = ""
    reason = "code"
    if pairingDigits(pin, 8) and not m.top.closing
        reply = sendDisplay({op: "join", zone: "tv", code: pin}, 27000)
        pin = ""
        if reply.status = 200 and validGrant(reply.data)
            grant = reply.data.access
            verify = reply.data.verify
            reply = invalid
            reason = runSession(grant, verify)
            grant = ""
            verify = ""
        else if reply.status = 0 or reply.status >= 500
            reason = "offline"
        else if reply.status = 429
            reason = "busy"
        end if
    end if
    m.top.unobserveField("accepted")
    m.top.unobserveField("closing")
    m.top.delivery = {state: "closed", reason: reason}
end sub

function runSession(grant as string, verify as string) as string
    reason = "left"
    if verify = "" and not m.top.closing
        ' The user may have chosen manual pairing. Wait for the scene
        ' to promote this Task before listening or accepting any content.
        m.top.offer = {state: "connect"}
        if awaitSignal(2200, 0) then reason = followScreen(grant, "")
    else if verify <> ""
        reason = followScreen(grant, verify)
    end if
    if reason <> "expired"
        ' A cancelled poll cannot satisfy the leave request.
        m.port = createObject("roMessagePort")
        goodbye = sendDisplay({op: "leave", access: grant}, 1100)
    end if
    return reason
end function

function followScreen(grant as string, verify as string) as string
    revision = 0
    retries = 0
    rapid = 0
    confirmed = (verify = "")
    homePending = confirmed
    if m.top.closing then return "left"
    if not confirmed then m.top.delivery = {state: "waiting", verify: verify}
    while not m.top.closing
        elapsed = createObject("roTimespan")
        elapsed.mark()
        packetOut = {op: "listen", access: grant, after: revision}
        slot = m.top.sampleSlot
        if slot >= 1 and slot <= 8 and revision > 2
            running = 1
            if slot > 4 then running = 0
            packetOut.geometry = [(slot - 1) mod 4, running]
        end if
        reply = sendDisplay(packetOut, 27000)
        if m.top.closing then return "left"
        if accessEnded(reply.status) then return "expired"
        data = reply.data
        if reply.status <> 200 or not validUpdate(data, revision)
            ' Never keep a private card visible during failed or untrusted transport.
            m.top.delivery = {state: "offline"}
            revision = 0
            retries = retries + 1
            if retries > 3 then return "offline"
            delays = [1000, 2000, 4000]
            if not awaitSignal(delays[retries - 1], -1) then return "left"
        else
            if data.state = "closed" then return "expired"
            if homePending and (data.state <> "ready" or data.revision <> 2) then return "offline"
            homePending = false
            retries = 0
            changed = data.revision <> revision
            packet = {state: data.state, revision: data.revision}
            if data.state = "waiting"
                if confirmed then return "expired"
                packet.verify = verify
            else if data.state <> "idle"
                confirmed = true
                verify = ""
                if data.state = "show"
                    packet.frame = data.frame
                    if data.reviewClock <> invalid then packet.reviewClock = data.reviewClock
                    packet.page = 0
                    if data.page <> invalid then packet.page = data.page
                end if
            end if
            m.top.delivery = packet
            ' The next listen is the laptop's receipt. Wait for the render thread first.
            if data.state = "show" or data.state = "ready" or data.state = "clear"
                if not awaitSignal(2200, data.revision)
                    if m.top.closing then return "left"
                    m.top.delivery = {state: "offline"}
                    return "offline"
                end if
            end if
            revision = data.revision
            data = invalid
            reply = invalid
            packet = invalid
            rapid = rapid + 1
            delay = pollDelay(elapsed.totalMilliseconds(), changed, rapid)
            if delay = 0
                rapid = 0
            else if not awaitSignal(delay, -1)
                return "left"
            end if
        end if
    end while
    return "left"
end function

' revision = -1 is an interruptible retry delay. Other waits require an explicit receipt.
function awaitSignal(timeout as integer, revision as integer) as boolean
    timer = createObject("roTimespan")
    timer.mark()
    remaining = timeout
    while remaining > 0
        event = wait(remaining, m.port)
        if event = invalid then exit while
        if type(event) = "roSGNodeEvent"
            if event.getField() = "closing" then return false
            if event.getField() = "accepted" and event.getData() = revision then return true
        end if
        remaining = timeout - timer.totalMilliseconds()
    end while
    return revision < 0
end function

function sendDisplay(payload as object, timeout as integer) as object
    failed = {status: 0, data: invalid}
    transfer = createObject("roUrlTransfer")
    transfer.setMessagePort(m.port)
    transfer.setUrl("https://jupiter-voice-studio.vercel.app/api/display")
    if not transfer.setCertificatesFile("common:/certs/ca-bundle.crt") then return failed
    transfer.enablePeerVerification(true)
    transfer.enableHostVerification(true)
    transfer.addHeader("Content-Type", "application/json")
    transfer.addHeader("Accept", "application/json")
    if payload.op = "available" then transfer.addHeader("X-AVA-Home", "1")
    timer = createObject("roTimespan")
    timer.mark()
    if not transfer.asyncPostFromString(formatJson(payload)) then return failed
    remaining = timeout
    while remaining > 0
        event = wait(remaining, m.port)
        if event = invalid then exit while
        if type(event) = "roSGNodeEvent"
            ' Drain one in-flight hint after manual pairing starts so a late connect
            ' can leave immediately instead of occupying the manual pairing slot.
            if event.getField() = "closing" and payload.op <> "available" then exit while
        else if type(event) = "roUrlEvent"
            if event.getSourceIdentity() = transfer.getIdentity()
                status = event.getResponseCode()
                if status < 0 then status = 0
                result = {status: status, data: invalid}
                if status = 200 and (payload.op = "join" or payload.op = "listen" or payload.op = "available")
                    body = event.getString()
                    if len(body) <= 32768 then result.data = parseJson(body)
                end if
                return result
            end if
        end if
        remaining = timeout - timer.totalMilliseconds()
    end while
    transfer.asyncCancel()
    return failed
end function
