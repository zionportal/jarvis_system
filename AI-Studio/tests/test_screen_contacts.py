"""A note or editor must never hide or approve private screen transfers."""
from pathlib import Path

source = Path(__file__).with_name("test_screen_content.py")
exec(compile(source.read_text(encoding="utf8").split("\nwith sync_playwright() as pw:", 1)[0],
             str(source), "exec"))

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    mail = open_studio("mail_center")
    # A separate window makes its first request before page routes attach.
    page.context.route("**/*", lambda req: mail["handle"](req) if req.request.url.startswith(site) else req.abort())
    page.set_viewport_size(dict(width=1280, height=720))

    def type_command(text):
        expect(q("#desktop-voice")).to_have_attribute("aria-pressed", "false")
        if q("#direction").is_visible():
            field = q("#direction")
        else:
            q("#desktop-options").click()
            field = q("#desktop-question")
        field.fill(text)
        field.press("Enter")
        expect(q("#desktop-voice")).to_have_attribute("aria-pressed", "false")

    type_command("Open screens")
    with page.expect_popup() as child:
        q("[data-sc=local]").click()
    tv = child.value
    tv.on("pageerror", lambda e: errors.append(str(e)))
    expect(tv.locator("#heading")).to_have_text("TV above")
    q("[data-sc=approve]").click()
    expect(q("[data-zone=tv]")).to_have_class("online")
    q("[data-sc=close]").click()
    type_command("Move my contacts to the TV")
    expect(q("#mail-tool #screens-prompt")).to_be_visible()
    expect(q("#mail-tool #desktop-voice")).to_be_visible()
    expect(tv.locator(".sv-screen")).to_have_count(0)
    type_command("Confirm sharing")
    expect(tv.locator(".sv-screen")).to_contain_text("Alex Morgan")
    expect(q("#mail-tool")).to_be_hidden()
    expect(q("#desktop-voice")).to_be_visible()
    type_command("Bring back from the TV")
    expect(q("#screens-return")).to_contain_text("Alex Morgan")
    q("[data-sc=return-close]").click()
    type_command("Disconnect all screens")
    assert not errors, errors
    browser.close()

print("Contact dialog supports the same laptop keyboard, mic, review and recall.")
