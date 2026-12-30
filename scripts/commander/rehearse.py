"""Drive only the Forge Web lobby. All gameplay stays in Forge."""
import sys, os
from playwright.sync_api import sync_playwright

def click(page, text):
    page.get_by_text(text, exact=True).first.click()

def sit(browser, url, name):
    page = browser.new_page(viewport={'width':1280,'height':800})
    if os.environ.get('KENNKO_FACES'):
        from skins import dress
        dress(page,name)
    page.set_default_timeout(18000)
    page.goto(url,wait_until="domcontentloaded")
    page.locator('input').first.fill(name)
    click(page, 'Continue')
    return page

def choose(page, name):
    change = page.get_by_text('Change deck', exact=True).first
    if not change.is_visible():
        click(page, 'Random Deck')
    change.click()
    click(page, 'Kennko ' + name)
    click(page, 'Use this deck')

def configure_ai(host, names):
    # Keep every computer in Forge. Only the human has a browser/controller.
    plates = host.locator('.plate')
    for i, name in enumerate(names):
        plate = plates.nth(i)
        if i:
            plate.locator('button.kind').first.click()
            host.locator('.kind-menu button').filter(has_text='Forge plays this seat').click()
            who = plate.locator('.who-name[contenteditable]')
            who.fill(name)
            who.press('Enter')
        plate.locator('button.sleeve').click()
        if i:
            click(host, 'Clear Filter')
        click(host, 'Kennko ' + name)
        click(host, 'Use this deck')
        plate.locator('.deck-name').filter(has_text='Kennko ' + name).wait_for()
        plate.get_by_text(name, exact=True).first.wait_for()

def setup(browser, url, names, computers=False):
    host = sit(browser, url, names[0])
    click(host, 'Play with Friends')
    click(host, 'Constructed')
    click(host, str(len(names)))
    if os.environ.get('KENNKO_MODE') != 'intro':
        host.get_by_text('Constructed', exact=True).last.click()
        host.locator('button').filter(has_text='Commander').first.click()
        host.get_by_text('Any', exact=True).first.wait_for()
        host.wait_for_timeout(700)
        host.mouse.move(4, 4)
        host.mouse.click(4, 4)
        host.wait_for_timeout(800)
    guests = [] if computers else [sit(browser, url, name) for name in names[1:]]
    host.bring_to_front()
    host.wait_for_timeout(900)
    if computers:
        configure_ai(host, names)
    else:
        choose(host, names[0])
    for guest, name in zip(guests, names[1:]):
        guest.get_by_text('Press when ready', exact=True).first.wait_for()
        choose(guest, name)
        click(guest, 'Press when ready')
    host.bring_to_front()
    host.wait_for_timeout(800)
    if host.get_by_text('Press when ready',exact=True).count():
        click(host, 'Press when ready')
    host.get_by_text('Play', exact=True).first.wait_for()
    return host

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=False)
        try:
            setup(browser, sys.stdin.readline().strip(), sys.argv[1:])
            print('ready', flush=True)
        except Exception:
            print('manual', flush=True)
        try:
            while browser.is_connected() and any(ctx.pages for ctx in browser.contexts):
                next(ctx.pages[0] for ctx in browser.contexts if ctx.pages).wait_for_timeout(500)
        finally:
            browser.close()
