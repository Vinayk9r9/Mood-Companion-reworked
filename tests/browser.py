import os, tempfile
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROME"), args=["--no-sandbox", "--disable-gpu"]
    )
    for width in (390, 1366):
        page = b.new_page(viewport={"width": width, "height": 850})
        page.set_default_timeout(6000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto("http://127.0.0.1:8000/")

        def click(name):
            page.get_by_role("button", name=name, exact=True).first.click()

        click("Explore offline")
        page.screenshot(path=f"{tempfile.gettempdir()}/home{width}.png")
        for n in range(10):
            page.locator("nav button").nth(n).click()
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                width,
                n,
            )
        click("Privacy")
        page.get_by_text("Save mood snapshots", exact=False).click()
        click("Home")
        page.locator("select").first.select_option("Sad")
        click("Journal")
        page.get_by_placeholder("Personal note").fill("hello")
        click("Music")
        click("Save A Walk")
        page.reload()
        click("Saved")
        assert page.get_by_text("A Walk", exact=True).count()
        click("Assistant")
        page.evaluate(
            """() => {window.SpeechRecognition=class {start(){setTimeout(()=>this.onerror({error:'not-allowed'}),10)} abort(){}}}"""
        )
        click("Listen")
        page.get_by_text("Mic · not-allowed").wait_for()
        page.get_by_label("Message").fill("Find something funny to watch")
        click("Send")
        assert page.get_by_text("Bluey", exact=True).count()
        click("Live monitor")
        if width == 1366:
            page.evaluate(
                """() => {navigator.mediaDevices.getUserMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext('2d');setInterval(()=>ctx.fillRect(0,0,640,480),100);return c.captureStream(10)}}"""
            )
            click("Enable camera")
            page.wait_for_timeout(500)
            print(page.locator(".camera h3").first.inner_text(), errors, flush=True)
            page.get_by_text("No face found", exact=False).wait_for()
            click("Pause")
            assert (
                page.evaluate(
                    "document.querySelector('video').srcObject.getTracks()[0].readyState"
                )
                == "ended"
            )
            click("Resume")
            page.get_by_text("No face found", exact=False).wait_for()
        else:
            page.add_init_script(
                "navigator.mediaDevices.getUserMedia=()=>Promise.reject(Error('denied'))"
            )
            page.reload()
            click("Live monitor")
            click("Enable camera")
            page.wait_for_timeout(500)
            print(page.locator(".camera h3").first.inner_text(), errors, flush=True)
            page.get_by_text("permission denied", exact=False).wait_for()
        click("Stop camera")
        assert not errors, errors
        print(width, "PASS")
    b.close()
