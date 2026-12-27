' One long-lived Task owns the grant. No grant ever becomes a SceneGraph field.
sub init()
    m.top.functionName = "runLink"
end sub

' A separate instance receives neither the PIN nor the viewer grant.
' A 204 response and an older server declining the hint are both silent.
sub sendAvailability()
    m.port = createObject("roMessagePort")
    m.top.observeField("closing", m.port)
    if not m.top.closing
        sendDisplay({op: "available", zone: "tv"}, 3500)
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
            reason = followScreen(grant, verify)
            if reason <> "expired"
                ' A cancelled poll cannot satisfy the leave request.
                m.port = createObject("roMessagePort")
                goodbye = sendDisplay({op: "leave", access: grant}, 1100)
            end if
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

function followScreen(grant as string, verify as string) as string
    revision = 0
    retries = 0
    rapid = 0
    confirmed = false
    if m.top.closing then return "left"
    m.top.delivery = {state: "waiting", verify: verify}
    while not m.top.closing
        elapsed = createObject("roTimespan")
        elapsed.mark()
        reply = sendDisplay({op: "listen", access: grant, after: revision}, 27000)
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
    timer = createObject("roTimespan")
    timer.mark()
    if not transfer.asyncPostFromString(formatJson(payload)) then return failed
    remaining = timeout
    while remaining > 0
        event = wait(remaining, m.port)
        if event = invalid then exit while
        if type(event) = "roSGNodeEvent"
            if event.getField() = "closing" then exit while
        else if type(event) = "roUrlEvent"
            if event.getSourceIdentity() = transfer.getIdentity()
                status = event.getResponseCode()
                if status < 0 then status = 0
                result = {status: status, data: invalid}
                if status = 200 and (payload.op = "join" or payload.op = "listen")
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
