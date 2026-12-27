' Only ordinary display text is passed from the network task to the scene.
function textValue(value as dynamic) as boolean
    return type(value) = "String" or type(value) = "roString"
end function

function wholeNumber(value as dynamic) as boolean
    if type(value) <> "Integer" and type(value) <> "roInt" and type(value) <> "roInteger" then return false
    return value >= 0
end function

function pairingDigits(value as dynamic, size as integer) as boolean
    if not textValue(value) then return false
    if len(value) <> size then return false
    for i = 1 to size
        if instr(1, "0123456789", mid(value, i, 1)) = 0 then return false
    end for
    return true
end function

function validAccess(value as dynamic) as boolean
    if not textValue(value) then return false
    return len(value) > 0 and len(value) <= 4096
end function

function validGrant(data as dynamic) as boolean
    if type(data) <> "roAssociativeArray" then return false
    if not validAccess(data.access) then return false
    return pairingDigits(data.verify, 4)
end function

function validTicket(value as dynamic) as boolean
    if not textValue(value) then return false
    if len(value) = 0 or len(value) > 320 then return false
    pattern = createObject("roRegex", "^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}(==)?|[A-Za-z0-9+/]{3}=?)?$", "")
    return pattern.isMatch(value)
end function

function homeRequest(section as dynamic) as object
    request = {op: "available", zone: "tv"}
    if section <> invalid
        ticket = section.read("ticket")
        if validTicket(ticket) then request.ticket = ticket
    end if
    return request
end function

function saveTicket(section as dynamic, previous as dynamic, ticket as string) as boolean
    if previous = ticket then return true
    if section = invalid or not validTicket(ticket) then return false
    if not section.write("ticket", ticket) then return false
    return section.flush()
end function

' Build the only home information that may cross into the render thread.
function homeOffer(data as dynamic) as dynamic
    if type(data) <> "roAssociativeArray" then return invalid
    if not validTicket(data.ticket) or not textValue(data.state) then return invalid
    if data.state = "match"
        if data.count() <> 3 or not textValue(data.phrase) then return invalid
        words = createObject("roRegex", "^[A-Z][a-z]{2,6} [A-Z][a-z]{2,6} [A-Z][a-z]{2,6}$", "")
        if not words.isMatch(data.phrase) then return invalid
        return {state: "match", phrase: data.phrase}
    else if data.state = "connect"
        if data.count() <> 3 or not validAccess(data.access) then return invalid
        return {state: "connect"}
    else if data.state = "remembered" or data.state = "manual"
        if data.count() = 2 then return {state: data.state}
    end if
    return invalid
end function

function validHeading(item as dynamic) as boolean
    if type(item) <> "roAssociativeArray" then return false
    if not textValue(item.title) then return false
    if len(item.title) > 120 then return false
    if item.subtitle <> invalid
        if not textValue(item.subtitle) then return false
        if len(item.subtitle) > 180 then return false
    end if
    return true
end function

function validFrame(frame as dynamic) as boolean
    if not validHeading(frame) then return false
    if not textValue(frame.kind) then return false
    kinds = ["radar", "day", "mail", "email", "contacts", "calendar", "cabinet", "campaign", "research", "study", "income", "audio"]
    found = false
    for each kind in kinds
        if frame.kind = kind then found = true
    end for
    if not found then return false
    if type(frame.sections) <> "roArray" then return false
    if frame.sections.count() < 1 or frame.sections.count() > 10 then return false
    for each item in frame.sections
        if not validHeading(item) then return false
        if type(item.lines) <> "roArray" then return false
        if item.lines.count() < 1 or item.lines.count() > 12 then return false
        for each part in item.lines
            if not textValue(part) then return false
            if len(part) > 600 then return false
        end for
    end for
    ' Match the sender's JSON size. Roku otherwise expands each non-ASCII character.
    return len(formatJson(frame, &h0001)) <= 20000
end function

function validUpdate(data as dynamic, previous as integer) as boolean
    if type(data) <> "roAssociativeArray" then return false
    if not textValue(data.state) then return false
    if data.state = "closed" then return true
    if not wholeNumber(data.revision) then return false
    if data.revision < previous then return false
    if data.state = "show"
        if data.page <> invalid
            if not wholeNumber(data.page) then return false
        end if
        return validFrame(data.frame)
    end if
    return data.state = "waiting" or data.state = "ready" or data.state = "clear" or data.state = "idle"
end function

function accessEnded(status as integer) as boolean
    return status = 401 or status = 403 or status = 410
end function

function pollDelay(elapsed as integer, changed as boolean, attempts as integer) as integer
    if changed or elapsed >= 1500 then return 0
    if attempts <= 1 then return 450
    if attempts = 2 then return 900
    return 1500
end function
