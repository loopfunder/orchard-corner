"""Optional headless acceptance test. Serve the project and pass its URL and an output directory."""
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip('/') + '/'
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
fixture = json.loads((Path(__file__).parent / 'fixtures/orchard-desk.json').read_text())
with sync_playwright() as p:
    flags = ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']
    if os.getenv('SINGLE_PROCESS'):
        flags += ['--single-process', '--in-process-gpu', '--disable-gpu']
    browser = p.chromium.launch(headless=True, executable_path=os.getenv('CHROMIUM_PATH'), args=flags)
    page = browser.new_page(viewport={'width':1440, 'height':1000}, reduced_motion='reduce')
    page.set_default_timeout(30000)
    expect.set_options(timeout=30000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    # Resolve the recorded desk reads inside the page so slow software WebGL
    # cannot starve a cross-process fixture response and trigger network backoff.
    page.add_init_script("""(() => {
      const desk = """ + json.dumps(fixture) + """;
      const read = window.fetch.bind(window);
      window.timelineReads = 0;
      window.activityPage = 0;
      window.mailboxPublished = false;
      const mailbox = """ + (Path(__file__).parent / 'fixtures/street-mailbox.json').read_text() + """;
      const balcony = {slot:'orchard-balcony',width_m:3.69,projection_m:.91,rail_height_m:.94,
        front_pickets:18,side_pickets:4,deck_bars:31,finish:'blackened-iron'};
      window.fetch = async (url, options) => {
        const u = new URL(url, location.href);
        if (u.origin===location.origin && u.pathname.endsWith('/parts/catalog.json')) {
          const catalog = await (await read(url, options)).json();
          for (const item of catalog.items) {
            item.design = null; item.builder = null; item.arrivedAt = null;
            if (item.item_id===balcony.slot) {
              item.design = balcony; item.builder = '~orchard-ironworker-75e0';
              item.arrivedAt = desk.timeline.items[1].accepted_at;
              item.spec.anchor = item.archivedMount.anchor; item.spec.envelope = item.archivedMount.envelope;
            } else if (item.item_id===mailbox.slot && window.mailboxPublished) item.design = mailbox;
          }
          return Response.json(catalog);
        }
        if (u.origin !== 'https://loopfunder.com' || u.pathname !== '/api/desk') return read(url, options);
        if (sessionStorage.getItem('offline')) throw Error('Desk unavailable');
        if (u.searchParams.get('action') === 'timeline') {
          ++window.timelineReads; return Response.json(desk.timeline);
        }
        const page = structuredClone(desk.activity[window.activityPage]);
        if (window.activityPage===0) page.live[1].state = 'checked';
        return Response.json(page);
      };
    })()""")
    page.route('https://loopfunder.com/js/world-presence.js', lambda r: r.fulfill(content_type='application/javascript',
        headers={'Access-Control-Allow-Origin':'*'},body="""export function join(project,{onChange}) {
        onChange({enabled:true,count:2,visitors:[{x:9,y:1,handle:'~river',slot:'shop-door'}]}); } export function move(p){window.lastPoint=p}
        export function leave(){window.left=true}"""))
    try:
        page.goto(base)
        expect(page.locator('#happening')).to_contain_text('Claimed by ~ada')
        expect(page.locator('canvas')).to_have_attribute('data-ready','true',timeout=60000)
        expect(page.locator('[data-state=claimed]')).to_have_count(1)
        expect(page.locator('[data-state=checked]')).to_have_count(1)
        expect(page.locator('#hotspots button')).to_have_count(page.locator('#cards button').count())
        page.locator('#people').click()
        expect(page.locator('#people-count')).to_have_text('2 people here')
        page.wait_for_function('window.lastPoint && Number.isFinite(lastPoint.x)')
        page.screenshot(path=str(out/'live-1440.png'))
        page.set_viewport_size({'width':375,'height':850})
        expect(page.locator('#happening')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        visible = page.locator('#cards button:visible')
        expect(visible).to_have_count(6)
        first_ids = visible.evaluate_all("nodes => nodes.map(n => n.dataset.id)")
        page.locator('#parts-next').click()
        expect(visible.first).to_be_focused()
        assert not set(first_ids).intersection(visible.evaluate_all("nodes => nodes.map(n => n.dataset.id)"))
        page.get_by_role('button', name='Built', exact=True).click()
        expect(visible).to_have_count(1)
        expect(visible.first).to_have_attribute('data-id', 'orchard-balcony')
        expect(page.locator('#parts-pages')).to_be_hidden()
        page.get_by_role('button', name='All parts', exact=True).click()
        assert first_ids == visible.evaluate_all("nodes => nodes.map(n => n.dataset.id)")
        assert visible.locator('img').evaluate_all(
            "async images => {await Promise.all(images.map(i => i.decode())); return images.every(i => i.naturalWidth > 0);}"
        )
        page.screenshot(path=str(out/'live-375.png'))
        page.locator('.hotspot[data-id="shop-door"]').focus()
        page.keyboard.press('Enter')
        expect(page.locator('#place-desk')).to_be_focused()
        expect(page.locator('#place-desk')).to_have_attribute('href','https://loopfunder.com/help-build/orchard-corner?claim=shop-door')
        page.locator('#place-detail').click()
        expect(page.locator('#copy-link')).to_be_visible()
        page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.copied=text}})")
        page.locator('#copy-link').click()
        assert page.evaluate('window.copied') == base+'#shop-door'
        page.locator('#dialog-close').click()
        page.goto(base+'#street-mailbox')
        expect(page.locator('#part-dialog')).to_be_visible()
        expect(page.locator('#dialog-status')).to_have_text('Claimed by ~ada')
        expect(page.locator('#contribute')).to_be_hidden()
        page.locator('#dialog-close').click()
        page.set_viewport_size({'width':1440,'height':1000})
        page.locator('#replay').click()
        expect(page.locator('#scrubber')).to_have_attribute('max','3')
        expect(page.locator('#replay-count')).to_contain_text('0 parts')
        page.locator('#scrubber').focus()
        page.keyboard.press('ArrowRight')
        expect(page.locator('#replay-count')).to_contain_text('1 part')
        page.keyboard.press('ArrowRight')
        expect(page.locator('#replay-count')).to_contain_text('2 parts')
        page.screenshot(path=str(out/'replay-1440.png'))
        page.keyboard.press('End')
        expect(page.locator('#replay-count')).to_contain_text('1 part')
        page.locator('#speed').select_option('16')
        page.locator('#play').click()
        expect(page.locator('#play')).to_have_text('Play again')
        page.locator('#back-live').click()
        expect(page.locator('#happening')).to_be_visible()
        assert page.evaluate('window.timelineReads') == 1
        def refresh(activity_page, published=False):
            page.locator('#live').click()
            page.evaluate('([p,b])=>{window.activityPage=p;window.mailboxPublished=b}',[activity_page,published])
            page.locator('#live').click()
        refresh(1)
        expect(page.locator('[data-id="street-mailbox"].hotspot')).to_have_attribute('data-state','submitted')
        expect(page.locator('[data-id="street-tree"][data-state]')).to_have_count(0)
        refresh(2)
        expect(page.locator('#happening')).to_contain_text('Accepted · awaiting published part')
        expect(page.locator('#built-count')).to_have_text('1')
        refresh(2,True)
        expect(page.locator('#built-count')).to_have_text('2')
        expect(page.locator('[data-id="street-mailbox"][data-placed]')).to_have_attribute('data-placed','Placed by ~ada')
        expect(page.locator('#happening')).to_contain_text('Placed by ~ada')
        refresh(3)
        expect(page.locator('#built-count')).to_have_text('1')
        expect(page.locator('#happening')).not_to_contain_text('Placed by ~ada')
        page.evaluate("sessionStorage.setItem('offline','1')")
        page.goto(base+'?replay=1')
        expect(page.locator('#replay-panel')).to_be_visible()
        expect(page.locator('#scrubber')).to_have_attribute('max',str(page.evaluate("Number(document.querySelector('#built-count').textContent)")))
        page.locator('#back-live').click()
        expect(page.locator('#happening')).to_contain_text('Placed by')
        assert not errors, errors
    finally:
        browser.close()
