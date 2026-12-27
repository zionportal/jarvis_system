sub Main()
    port = CreateObject("roMessagePort")
    screen = CreateObject("roSGScreen")
    screen.setMessagePort(port)
    scene = screen.createScene("AvaDisplay")
    scene.observeField("exitRequested", port)
    screen.show()
    while true
        event = wait(0, port)
        if type(event) = "roSGNodeEvent"
            if event.getData() = true
                screen.close()
                return
            end if
        else if type(event) = "roSGScreenEvent"
            if event.isScreenClosed() then return
        end if
    end while
end sub
