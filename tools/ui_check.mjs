// Drive the page with Playwright: dispatch, fast-forward, claim, read the report, screenshot each tab.
// Set PLAYWRIGHT_DIR to a folder that has playwright installed.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const pwDir = process.env.PLAYWRIGHT_DIR || 'C:/fight/life-matters-reference-engine/gui';
const { chromium } = createRequire(path.join(pwDir, 'x.js'))('playwright');
const outDir = process.argv[2] || path.join(root, 'temp_screens');
fs.mkdirSync(outDir, { recursive: true });
// a free port from the system, a fixed one can be taken by another program
const port = await new Promise((res) => { const srv = net.createServer(); srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => res(p)); }); });
const server = spawn('python', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
// wait until the server answers, a slow machine can take longer than a fixed pause
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(`http://127.0.0.1:${port}/index.html`)).ok) break; } catch (e) { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 200));
}
const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.setDefaultTimeout(Number(process.env.UI_TIMEOUT) || 30000);
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
try {
  const ok = (label, cond) => console.log(label + ':', cond ? 'ok' : 'MISMATCH');
  const play = page.locator('[data-clk=play]');
  const setClockPlaying = async (running) => {
    // dispatched, since a panel open over the page lies over the clock as every pop-up does
    if ((await play.getAttribute('class')).split(' ').includes('running') !== running) await play.dispatchEvent('click');
  };
  // the game is one page; go('home') closes every pop-up, go(panel) opens one of the agency panels in the header, roster, items or antiques,
  // and the old name shop stands for the roster
  // pop-ups stack, so Escape is pressed until none is left
  const closeAll = async () => { for (let i = 0; i < 5 && (await page.locator('#modal .modalbg').count()); i++) await page.keyboard.press('Escape'); };
  const go = async (tab) => {
    await closeAll();
    // the lists show five rows by default, the test asks for the longest page so every item is on the first one
    await page.evaluate(() => { const pg = window.__game.ui.state.pager; for (const id of ['shop_modern', 'shop_future', 'inv', 'ants', 'home_staff', 'hire', 'pending', 'log']) pg[id] = { size: 50, page: 0 }; window.__game.ui.render(); });
    if (tab !== 'home') await page.click(`#panels #panel-${tab === 'shop' ? 'roster' : tab}`);
  };
  const tool = async (id) => { if (await page.locator('#modal .modalbg').count()) await page.keyboard.press('Escape'); await page.click(`#tools [data-act=modalopen][data-id=${id}]`); };
  const sub = async (id) => { await go({ modern: 'items', future: 'items', inv: 'items', ants: 'antiques', hire: 'roster', staff: 'roster' }[id]); };
  // a pin opens the event list even if the city has only one story
  const pick = async (pin, ev) => { await page.click(`.map [data-id=${pin}] .hit`, { force: true }); const row = page.locator(`#modal .evrow[data-id=${ev}]`); if (await row.count()) await row.click(); };
  const openFilter = () => page.evaluate(() => { window.__game.ui.state.map.filterOpen = true; window.__game.ui.render(); });
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh&devtools`);
  await page.waitForSelector('.lead');
  // every item these checks name must still be in the game; a retired one fails here by name instead of somewhere later
  const named = [...new Set(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/[a-z]+(?:_[a-z0-9]+)+/g))];
  const gone = await page.evaluate((ids) => { const I = window.__game.D.get('items'); return ids.filter((k) => k in I && !I[k].playable); }, named);
  ok('every item the checks name is in the game' + (gone.length ? ': not ' + gone.join(', ') : ''), gone.length === 0);
  // a new game opens with the disclaimer before the character and agency setup
  await page.waitForSelector('#modal .welcome');
  ok('a new game opens with the welcome and its notice about the people in the game', await page.locator('#modal .welcome a[href*=issues]').isVisible() && (await page.locator('#modal .mclose').count()) === 0);
  const rightsMail = await page.evaluate(() => window.__game.D.get('config.meta.links.mail'));
  ok('the welcome has one link for each feedback channel',
    (await page.locator('#modal .welcome a[href*=issues]').count()) === 1 &&
    (await page.locator(`#modal .welcome a[href="${rightsMail}"]`).count()) === 1 &&
    await page.locator(`#modal .welcome a[href="${rightsMail}"]`).isVisible());
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  ok('the welcome does not close on Escape or on a click beside it', (await page.locator('#modal .welcome').count()) === 1);
  ok('the Sun Yat-sen story is open from the start, with the relic of its own', await page.evaluate(() => { const S = window.__game.ctx.S(); return S.locks.includes('relic_sun_yat_sen_guangzhou') && S.antiques.includes('relic_sun_yat_sen_guangzhou') && S.locks.filter((x) => x === 'relic_sun_yat_sen_guangzhou').length === 1; }));
  await page.click('[data-act=welcomeack]');
  // the founder: a name is required, points are spent from a pool, and the traits are limited
  const fo = () => page.evaluate(() => { const g = window.__game, S = g.ctx.S(); return { f: S.founder, n: Object.values(g.D.get('staff.staff')).filter((x) => !x.dev_only).length, hired: S.staff[S.founder.id].hired }; });
  ok('the default character is male and the start button waits for a name', await page.locator('#founder-gender').inputValue() === 'm' && await page.locator('[data-act=welcomestart]').isDisabled());
  await page.fill('#founder-name', 'Test Founder');
  ok('a name alone is not enough to start', await page.locator('[data-act=welcomestart]').isDisabled());
  const f0 = await fo();
  ok('the founder is the 51st employee and hired', f0.n === 51 && f0.hired && f0.f.name === 'Test Founder');
  await page.click('[data-act=founderattr][data-id="wit:1"]');
  await page.click('[data-act=founderattr][data-id="wit:1"]');
  await page.click('[data-act=founderattr][data-id="wit:1"]');
  const f1 = await fo();
  ok('points come from a pool of 22, start at four each and stop when it is empty', f1.f.base.wit === 6 && Object.values(f1.f.base).reduce((a, b) => a + b, 0) === 22);
  await page.click('[data-act=founderattr][data-id="will:-1"]');
  await page.click('[data-act=founderattr][data-id="wit:1"]');
  const f2 = await fo();
  ok('a point taken from one attribute can be given to another', f2.f.base.will === 3 && f2.f.base.wit === 7);
  ok('spending all points still requires a trait', await page.locator('[data-act=welcomestart]').isDisabled());
  for (const tr of ['kind', 'curious', 'bold']) await page.click(`[data-act=foundertrait][data-id=${tr}]`);
  ok('at most two traits', (await fo()).f.traits.length === 2);
  ok('a named character with no points left and at least one trait can start', await page.locator('[data-act=welcomestart]').isEnabled());
  await page.selectOption('#founder-gender', 'f');
  ok('the gender is kept', (await fo()).f.gender === 'f');
  const startBefore = await page.evaluate(() => window.__game.ctx.S().startRandom.join());
  await page.click('[data-act=rerollstart]');
  ok('the two random places can be drawn again before the first trip', (await page.evaluate(() => window.__game.ctx.S().startRandom.join())) !== startBefore && (await page.locator('#modal .welcome .startplaces li').count()) === 3);
  const crewInfo = () => page.evaluate(() => { const g = window.__game, S = g.ctx.S(); return { offer: S.startStaff.offer, pick: S.startStaff.pick, regions: new Set(S.startStaff.offer.map((id) => g.D.get('staff.staff.' + id).region)).size, hired: Object.keys(S.staff).filter((k) => S.staff[k].hired && !g.D.get('staff.staff.' + k)?.dev_only) }; });
  const c0 = await crewInfo();
  ok('the crew is the founder and two drawn from different regions, with nothing to pick', c0.offer.length === 2 && c0.regions === 2 && c0.pick.length === 2 && c0.hired.length === 3 && (await page.locator('#modal .welcome .startstaff li').count()) === 2 && (await page.locator('[data-act=startpick]').count()) === 0);
  await page.click('[data-act=rerollstaff]');
  const c3 = await crewInfo();
  ok('the two can be drawn again, still from two regions', c3.offer.join() !== c0.offer.join() && c3.regions === 2 && c3.hired.length === 3);
  await page.reload();
  await page.waitForSelector('#founder-name');
  ok('refresh keeps the acknowledgement, character and crew', (await page.locator('#founder-name').inputValue()) === 'Test Founder' && (await fo()).f.gender === 'f' && (await crewInfo()).offer.join() === c3.offer.join());
  await page.click('[data-act=rerollfounder]');
  ok('randomizing creates a named character with a valid allocation', await page.evaluate(() => {
    const f = window.__game.ctx.S().founder;
    return f.name && f.name !== 'Test Founder' && Object.values(f.base).reduce((a, b) => a + b, 0) === 22 && new Set(f.traits).size === 2;
  }));
  await page.click('[data-act=welcomestart]');
  // the game guide: the first tip points at the map, dismissing it puts it away in the save, short funds bring their tip back each time
  await page.waitForSelector('#guide:not([hidden])');
  ok('a new game opens the tour on one pin of the map', await page.locator('svg.map g.pt.guide-hl').count() === 1 && (await page.locator('#guide p').textContent()).length > 0);
  await page.click('#guide [data-guide=ok]');
  ok('a dismissed tip is put away in the save', await page.evaluate(() => window.__game.ctx.S().guide.seen.includes('pin')) && await page.locator('svg.map g.pt.guide-hl').count() === 0);
  await page.evaluate(() => { const g = window.__game; g.ctx.S().funds = 1; g.ui.render(); });
  ok('short funds bring a tip that points at what can raise them, with the days of wages left', await page.locator('#panel-antiques.guide-hl, #panel-roster.guide-hl').count() === 1 && /\d/.test(await page.locator('#guide p').textContent()));
  ok('the tip sits beside the control, not over it', await page.evaluate(() => { const a = document.getElementById('guide').getBoundingClientRect(), b = document.querySelector('.guide-hl').getBoundingClientRect(); return a.top >= b.bottom || a.bottom <= b.top; }));
  await page.click('#guide [data-guide=off]');
  ok('no more tips turns the guide off in the settings', await page.evaluate(() => window.__game.ctx.settings.get('guide') === false) && await page.locator('#guide:not([hidden])').count() === 0);
  await page.evaluate(() => { const g = window.__game; g.ctx.S().funds = g.D.get('config.office.start_funds'); g.ui.render(); });
  // the rest of the checks use a known crew
  await page.evaluate(() => { const S = window.__game.ctx.S(); for (const k of Object.keys(S.staff)) S.staff[k].hired = ['s_ning', 's_zhou', 's_arjun', 's_founder'].includes(k); S.hire = null; for (const a of ['pump_rust']) { if (!S.locks.includes(a)) S.locks.push(a); if (!S.antiques.includes(a)) S.antiques.push(a); } });
  ok('the button begins the game and it is remembered', (await page.locator('#modal .welcome').count()) === 0 && (await page.evaluate(() => window.__game.ctx.S().welcomed)) === true);
  ok('the clock stands still before the first trip, with a hint', (await page.evaluate(() => window.__game.ctx.S().clock.speed)) === 0 && (await page.locator('#clock .chipwrap .chip').count()) === 1 && (await page.locator('#clock svg.ring').count()) === 1);
  const headerLayout = () => page.evaluate(() => ['#top', '#navrow', '#panels', '.clock-playback', '#res', '#home-complete'].map((selector) => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return [x, y, width, height].join(',');
  }).join('|'));
  const homeHeader = await headerLayout();
  ok('the second row reads the clock, then the funds and energy, with the panels at the right end', await page.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect();
    const row = r('#navrow'), clock = r('.clock-playback'), res = r('#res'), panels = r('#panels');
    return clock.left - row.left < 4 && clock.right <= res.left && res.right <= panels.left && row.right - panels.right < 4 && Math.abs(clock.top - panels.top) < 20;
  }));
  await page.locator('#top').screenshot({ path: path.join(outDir, '0_header.png') });
  await go('shop');
  ok('an open panel leaves the header layout as it was', await headerLayout() === homeHeader);
  const returnHome = page.locator('#home-complete');
  ok('the home button stays disabled below the energy goal with a panel open', await returnHome.isVisible() && await returnHome.isDisabled());
  const startEnergy = await page.evaluate(() => {
    const { D, ctx, ui } = window.__game;
    const energy = ctx.S().energy;
    ctx.S().energy = D.get('config.office.home_cost');
    ui.render();
    return energy;
  });
  await go('home');
  await returnHome.click();
  ok('the home button opens the completion dialog', await page.locator('#modal .sharebox').isVisible());
  await page.keyboard.press('Escape');
  await page.evaluate(async (energy) => { const { ctx, ui } = window.__game; ctx.S().energy = energy; ui.render(); await ctx.save(); }, startEnergy);
  await go('home');
  await tool('wiki');
  await page.reload();
  await page.waitForSelector('#top:not([hidden]) #title');
  ok('restoring the encyclopedia on reload finishes startup', await page.locator('#modal .wiki').isVisible() && await page.locator('#bootloading').isHidden());
  await page.keyboard.press('Escape');
  // Guangzhou is the only remaining Sun Yat-sen episode, and its statue is a medium.
  const ep = await page.evaluate(() => {
    const g = window.__game, o = g.ui.office, S = g.ctx.S();
    const d = o.launch('sun_yat_sen_1924', { seed: 1, staffId: 's_ning', items: {} });
    d.readyDay = S.clock.day; o.claim(d.id);
    const prose = g.D.get('text.eras.sun_yat_sen_1924').story_prose;
    const excerptId = Object.keys(prose.excerpts).find((id) => d.report.points.some((p) => p.id === id && p.hit && !p.cut));
    const excerpt = prose.excerpts[excerptId]?.replaceAll('{staff}', d.report.staff);
    g.ui.state.modal = { kind: 'report', id: d.id };
    g.ui.render();
    const inRecord = !!excerpt && Array.from(document.querySelectorAll('#modal .tl li.star')).some((line) => line.textContent.includes(excerpt));
    document.querySelector('#modal [data-act=shareopen]').click();
    const inShare = !!excerpt && document.querySelector('#modal #sharecanvas')?.getAttribute('aria-label').includes(excerpt);
    g.ui.state.modal = null;
    g.ui.state.modalStack = [];
    const an = g.D.get('antiques.antiques');
    const odds = g.ctx.backend.findOdds ? g.ctx.backend.findOdds('sun_yat_sen_1924') : null;
    const events = g.D.get('catalog.events');
    const removed = ['sun_yat_sen_beijing_1925', 'sun_yat_sen_university_1926'];
    const out = {
      removed: removed.every((id) => !events.some((event) => event.id === id) && !an['relic_' + id]),
      medium: an.relic_sun_yat_sen_guangzhou.kind === 'medium' && !an.relic_sun_yat_sen_guangzhou.playable,
      found: d.paid.antique || null,
      foundYear: d.paid.antique ? (an[d.paid.antique].era ? g.ctx.era(an[d.paid.antique].era).raw.metadata.era.year : events.find((x) => x.id === an[d.paid.antique].event).year) : null,
      stay: g.ctx.backend.eraStay('sun_yat_sen_1924'), inRecord, inShare,
    };
    // the trip is taken back out so the rest of the checks start from a clean log
    S.dispatches = S.dispatches.filter((x) => x.id !== d.id); if (S.trips) S.trips = S.trips.filter((x) => x.id !== d.id); S.seq -= 1; S.staff.s_ning.restUntil = 0; delete S.staff.s_ning.storyBests; S.visited = S.visited.filter((x) => x !== 'sun_yat_sen_1924'); delete S.stars.sun_yat_sen_1924; S.energy = 0; g.ctx.save(); g.ui.render();
    return out;
  });
  ok('the removed Sun Yat-sen episodes and their relics are absent', ep.removed);
  ok('the statue that opens the first place is a medium, not an antique', ep.medium);
  ok('an antique found on a trip is from an earlier year', ep.found === null || ep.foundYear < 1924);
  ok('a story can carry its own length of stay', ep.stay === 7);
  ok('a full model’s report and share caption use the same won passage', ep.inRecord && ep.inShare);
  // the real pace is one minute a day at 1x, the test runs the clock at three seconds a day
  ok('1x is one real minute per game day', await page.evaluate(() => window.__game.D.get('config.clock').sec_per_day === 60));
  await page.evaluate(() => { window.__game.D.get('config.clock').sec_per_day = 3; });
  await page.screenshot({ path: path.join(outDir, '0_home.png'), fullPage: true });
  await page.waitForSelector('#res .rv');
  await openFilter();
  await page.screenshot({ path: path.join(outDir, '1_office.png'), fullPage: true });
  // dispatch through the world map
  // tooltip on a trait chip, and a staff link opens the wiki with only its category expanded
  await page.evaluate(() => { window.__game.ui.state.modal = { kind: 'dispatch' }; window.__game.ui.render(); });
  await page.hover('a.chip.tr >> nth=0');
  ok('trait tooltip shows', (await page.locator('#tip').isVisible()) && (await page.locator('#tip').innerText()).length > 0);
  await page.click('#modal a.wl[data-act=staffopen] >> nth=0');
  await page.waitForSelector('#modal .radarwrap');
  ok('a name opens the status page with attributes, implants and records', (await page.locator('#modal table.attrs tbody tr').count()) === 5 && (await page.locator('#modal .sec', { hasText: '义体' }).count()) >= 1);
  ok('the status page is a pop-up over the dispatch pop-up', (await page.locator('#modal .storyfull').count()) === 0 && (await page.evaluate(() => window.__game.ui.state.modalStack.map((m) => m.kind).join())) === 'dispatch');
  await page.click('#modal a.wl[data-act=wiki][data-id="staff:s_ning"]');
  await page.waitForSelector('.wiki');
  ok('the encyclopedia is one step further and expands only its category', (await page.locator('.wcat[open]').count()) === 1);
  // the wiki opens over the pop-up it was opened from, and closing it gives that pop-up back
  ok('the wiki is a pop-up over the status page', (await page.locator('#modal .wikibox').count()) === 1);
  await page.keyboard.press('Escape');
  ok('closing the wiki gives back the status page', (await page.locator('#modal .radarwrap').count()) === 1 && (await page.locator('#modal .wikibox').count()) === 0);
  await page.keyboard.press('Escape');
  ok('closing the status page gives back the dispatch pop-up', (await page.locator('#modal .storyfull').count()) === 1);
  await page.keyboard.press('Escape');
  await tool('wiki');
  ok('the wiki keeps its state when it is opened again', (await page.locator('.wcat[open]').count()) === 1 && (await page.locator('#wiki-article h2').count()) === 1);
  await go('home');
  await go('home');
  await page.waitForSelector('svg.map');
  const vb0 = await page.evaluate(() => Number(document.querySelector('svg.map').getAttribute('viewBox').split(' ')[2]));
  await page.click('[data-act=mapz][data-id=in]');
  const vb1 = await page.evaluate(() => Number(document.querySelector('svg.map').getAttribute('viewBox').split(' ')[2]));
  ok('zoom in narrows the view', vb1 < vb0);
  await page.click('[data-act=mapz][data-id=reset]');
  await page.fill('#map-from', '-500');
  ok('negative year shows with a prefix', (await page.locator('#map-fromtxt').innerText()) === '前500');
  await page.fill('#map-from', '1840');
  await page.evaluate(() => { const m = window.__game.ui.state.map; m.z = 12; m.cx = 179.86; m.cy = 32.5; window.__game.ui.render(); });
  await page.click('.map [data-id=london_soho] .hit', { force: true });
  ok('a pin opens the events of its place as a grid in a pop-up, and the page has no list of events', (await page.locator('#modal .evgrid .evrow').count()) > 1 && (await page.locator('#map-events').count()) === 0 && (await page.locator('#view .evrow').count()) === 0);
  await page.click('#modal .evrow[data-id=broad_street_1854]');
  ok('an event opens the dispatch pop-up, with a way back to the list', (await page.locator('#modal .storyfull').count()) === 1 && (await page.locator('#modal [data-act=modalplace]').count()) === 1);
  await page.click('#modal [data-act=modalplace]');
  ok('the way back shows the list again', (await page.locator('#modal .evgrid').count()) === 1);
  await page.mouse.click(5, 5);
  ok('a click on the dark ground closes the pop-up', (await page.locator('#modal .mbox').count()) === 0);
  await pick('london_soho', 'broad_street_1854');
  await page.keyboard.press('Escape');
  ok('Escape closes it too', (await page.locator('#modal .mbox').count()) === 0);
  await page.fill('#map-q', 'xyz-no-match');
  ok('filter hides all pins', (await page.locator('svg.map .pt').count()) === 0);
  await page.fill('#map-q', '');
  ok('filter restore pins', (await page.locator('svg.map .pt').count()) > 2);
  ok('an event with a full model is one pin, the pin of the model', (await page.locator('svg.map [data-id="scutari_barrack_hospital"]').count()) === 1 && (await page.locator('svg.map [data-id="cell:nightingale_scutari"]').count()) === 0);
  await page.check('#map-counts');
  ok('the counts switch puts the number of events on the pins', (await page.locator('svg.map .pt text.cnt').count()) > 2);
  await page.uncheck('#map-counts');
  ok('and takes them off', (await page.locator('svg.map .pt text.cnt').count()) === 0);
  await pick('london_soho', 'broad_street_1854');
  await page.click('[data-act=autocfg]');
  await page.waitForSelector('.lpin [data-act=dec]', { timeout: 60000 });
  ok('auto configure puts a kit in the carry box', true);
  ok('the pop-up holds the story, who goes and what they carry in a half each, and the send button', (await page.locator('#modal .mbox .lbox').count()) >= 3 && (await page.locator('#modal .cols2.desk > div').count()) === 2 && (await page.locator('#modal [data-act=send]').count()) === 1);
  ok('plots are not picked by hand, the story names the ideas', (await page.locator('[data-act=plotpick]').count()) === 0 && (await page.locator('#modal .lbox ul li').count()) >= 1);
  // the automatic set-up may already have chosen one of them, so click one that is not chosen yet
  const other = (await page.locator('[data-act=pickstaff][data-id=s_zhou]').count()) ? 's_zhou' : 's_ning';
  await page.click(`[data-act=pickstaff][data-id=${other}]`);
  ok('picked staff is marked', (await page.locator(`.pickrow.on a.wl[data-id="${other}"]`).count()) === 1);
  await page.screenshot({ path: path.join(outDir, '2_dispatch.png'), fullPage: true });
  await page.click('[data-act=send]');
  ok('sending closes the pop-up and the trip shows below the map, beside the log', (await page.locator('#modal .mbox').count()) === 0 && (await page.locator('#home-pending').count()) === 1 && (await page.evaluate(() => document.getElementById('home-pending').compareDocumentPosition(document.getElementById('home-map')) & Node.DOCUMENT_POSITION_PRECEDING)) > 0 && await page.evaluate(() => { const a = document.getElementById('home-pending').getBoundingClientRect(), b = document.getElementById('home-log').getBoundingClientRect(); return a.right <= b.left && Math.abs(a.top - b.top) < 4; }));
  ok('the first trip starts the clock at 1x', (await page.evaluate(() => window.__game.ctx.S().clock.speed)) === 1);
  await setClockPlaying(false);
  // the trip is made to be home by moving its day, as the clock would
  await page.waitForSelector('.pend-away');
  await page.evaluate(() => { const S = window.__game.ctx.S(); for (const d of S.dispatches.filter((x) => !x.claimed)) d.readyDay = S.clock.day; window.__game.ui.render(); });
  await page.waitForSelector('[data-act=claim]');
  ok('a ready report shows a pulsing claim on the home page', (await page.locator('#home-staff-panel .chip.pulse').count()) === 1);
  await page.click('[data-act=claim]');
  // the full record is open by default
  await page.waitForSelector('.tl');
  const reportKeepsScroll = await page.evaluate(() => {
    const backdrop = document.querySelector('#modal .modalbg');
    const originalOffset = backdrop.scrollTop;
    backdrop.scrollTop = 100;
    const offset = backdrop.scrollTop;
    window.__game.ui.render(true);
    const current = document.querySelector('#modal .modalbg');
    const stable = offset > 0 && backdrop === current && current.scrollTop === offset;
    current.scrollTop = originalOffset;
    return stable;
  });
  ok('background redraws keep the expanded report scroll container and position', reportKeepsScroll);
  // the sync points are lines of the record now, a won point starred on its day, so the checks read the points of the trip that was just claimed
  const lastPoints = await page.evaluate(() => window.__game.ctx.S().dispatches.filter((d) => d.claimed).slice(-1)[0].report.points);
  ok('the summary lists every sync point and marks the ones hit', await page.evaluate((pts) => document.querySelectorAll('#modal .settlerows li.hit, #modal .settlerows li.miss').length === pts.length && document.querySelectorAll('#modal .settlerows li.hit').length === pts.filter((p) => p.hit).length, lastPoints));
  ok('the milestone lines of the points are starred in the timeline', (await page.locator('.tl li.star').count()) === lastPoints.filter((p) => p.hit && !p.bonus).length);
  await page.screenshot({ path: path.join(outDir, '4_report.png'), fullPage: true });
  // the share pop-up draws a card with a QR code that reads back as the site address
  await page.click('[data-act=shareopen]');
  await page.waitForSelector('#modal #sharecanvas');
  await page.screenshot({ path: path.join(outDir, '4b_share.png'), fullPage: true });
  const shareUrl = await page.evaluate(() => window.__game.D.get('config.meta.links.site'));
  const png = await page.evaluate(() => document.getElementById('sharecanvas').toDataURL('image/png'));
  if (process.env.QR_DIR) {
    const rq = createRequire(path.join(process.env.QR_DIR, 'x.js'));
    const { PNG } = rq('pngjs');
    const jsQR = rq('jsqr');
    const img = PNG.sync.read(Buffer.from(png.split(',')[1], 'base64'));
    const found = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
    ok('share card QR reads back as the site address', !!found && found.data === shareUrl);
  }
  ok('share page has save and copy', (await page.locator('[data-act=sharesave]').count()) === 1 && (await page.locator('[data-act=sharecopy]').count()) === 1);
  await page.mouse.click(5, 5);
  ok('closing the share pop-up returns to the report dialog', (await page.locator('#modal .reportbox .tl').count()) === 1);
  const inv = await page.evaluate(() => window.__game.ctx.S().inv);
  ok('stock was consumed', inv.chlorine_tablet < 40 || inv.ors_pack < 40 || inv.handbook < 1);
  const before = await page.evaluate(() => window.__game.ctx.S().energy);
  await page.reload();
  await page.waitForSelector('.tl');
  await page.evaluate(() => { window.__game.D.get('config.clock').sec_per_day = 3; });
  const after = await page.evaluate(() => window.__game.ctx.S().energy);
  ok('energy kept after reload', before === after);
  // shop: the used anchor is locked, antiques sell and buy, items buy and sell
  await go('shop');
  await sub('ants');
  await page.waitForSelector('[data-act=antlock]');
  // half a screen wide, an antique is still one line and the bulk transfer button stays beside the note
  await page.setViewportSize({ width: 700, height: 900 });
  const antRows = await page.evaluate(() => [...document.querySelectorAll('#lb-ants tbody tr')].map((tr) => Math.round(tr.getBoundingClientRect().height)));
  ok('at half a screen an antique row is one line' + (antRows.every((h) => h < 44) ? '' : ': heights ' + antRows.join(',')), antRows.length > 0 && antRows.every((h) => h < 44) && await page.evaluate(() => { const a = document.querySelector('.panel-actions > span').getBoundingClientRect(), b = document.querySelector('.panel-actions [data-act=sellspares]').getBoundingClientRect(); return b.left >= a.right - 1 && b.top < a.bottom; }));
  await page.setViewportSize({ width: 1100, height: 900 });
  ok('the antiques panel holds the bulk transfer button without a grant filter', (await page.locator('#modal .panel-actions [data-act=sellspares]').count()) === 1 && (await page.locator('#grant-tier').count()) === 0);
  ok('grants follow the historical year and remain fixed across office days', await page.evaluate(() => {
    const { ctx, ui } = window.__game;
    const clock = ctx.S().clock;
    const day = clock.day;
    const quote = (id) => ui.office.grantQuote(id, 0).base;
    const ids = ['relic_tagore_santiniketan', 'relic_smith_kirkcaldy', 'relic_copernicus_frombork', 'relic_fibonacci_pisa', 'relic_omar_khayyam_nishapur', 'relic_socrates_athens'];
    const early = ids.map(quote);
    clock.day += 90;
    const late = ids.map(quote);
    clock.day = day;
    return early.join(',') === '500,600,700,800,900,1000' && early.join(',') === late.join(',');
  }));
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.antiques = S.antiques.filter((x) => x !== 'pump_rust'); S.antiques.push('pump_rust'); const A = window.__game.D.get('antiques.antiques'); S.locks = S.locks.filter((x) => !A[x].era); S.locks.push('pump_rust'); window.__game.ui.render(); });
  ok('anchored antique cannot be sold', await page.locator('[data-act=antsell][data-id=pump_rust]').isDisabled());
  ok('the last open place cannot be released', await page.locator('[data-act=antlock][data-id=pump_rust]').isDisabled());
  await page.evaluate(() => { window.__game.ctx.S().antiques.push('clinic_bell'); window.__game.ui.render(); });
  ok('a found antique opens nothing until it is anchored', await page.evaluate(() => !window.__game.ctx.S().locks.includes('clinic_bell')));
  await page.click('[data-act=antlock][data-id=clinic_bell]');
  ok('anchoring opens its place', await page.evaluate(() => window.__game.ctx.S().locks.includes('clinic_bell')));
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.autoAnchored = S.autoAnchored.filter((id) => id !== 'pump_rust'); });
  await page.click('[data-act=antlock][data-id=pump_rust]');
  await page.evaluate(() => { window.__game.ui.office.anchorFound(); window.__game.ui.render(); });
  ok('auto mode respects the first release of an antique it never anchored', await page.evaluate(() => !window.__game.ctx.S().locks.includes('pump_rust')));
  ok('release then sell possible', !(await page.locator('[data-act=antsell][data-id=pump_rust]').isDisabled()));
  await page.click('[data-act=antlock][data-id=pump_rust]');
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.antiques = S.antiques.filter((x) => x !== 'clinic_bell'); S.antiques.push('clinic_bell'); window.__game.ui.render(); });
  ok('the only copy of an anchored antique cannot be sold', await page.locator('[data-act=antsell][data-id=clinic_bell]').isDisabled());
  await page.evaluate(() => { window.__game.ctx.S().antiques.push('clinic_bell'); window.__game.ui.render(); });
  const fundsA = await page.evaluate(() => window.__game.ctx.S().funds);
  await page.click('[data-act=antsell][data-id=clinic_bell]');
  ok('a spare copy sells for funds and the anchored one stays', await page.evaluate((f) => window.__game.ctx.S().funds > f && window.__game.ctx.S().antiques.filter((x) => x === 'clinic_bell').length === 1 && window.__game.ctx.S().locks.includes('clinic_bell'), fundsA));
  // the time shop is paid in time energy, and an item sells back for exactly what it cost, in either shop
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.energy = 300; S.funds = 1000; window.__game.ui.render(); });
  const pre = await page.evaluate(() => ({ e: window.__game.ctx.S().energy, f: window.__game.ctx.S().funds }));
  await sub('future');
  await page.click('[data-act=cartinc][data-id=radiation_shield]');
  await page.click('[data-act=cartbuy][data-id=future]');
  ok('future goods are paid in time energy and the funds stay', await page.evaluate((b) => { const S = window.__game.ctx.S(); return S.energy === b.e - window.__game.D.get("items.radiation_shield.cost") && S.funds === b.f && S.inv.radiation_shield === 1; }, pre));
  await sub('inv');
  await page.click('[data-act=shopsell][data-id=radiation_shield]');
  ok('selling a future good returns the time energy it cost, with no loss', await page.evaluate((b) => { const S = window.__game.ctx.S(); return S.energy === b.e && S.funds === b.f && !S.inv.radiation_shield; }, pre));
  await sub('modern');
  await page.click('[data-act=cartinc][data-id=ors_pack]');
  await page.click('[data-act=cartbuy][data-id=modern]');
  await sub('inv');
  await page.click('[data-act=shopsell][data-id=ors_pack]');
  ok('selling a modern good returns the funds it cost, with no loss', await page.evaluate((b) => window.__game.ctx.S().funds === b.f, pre));
  await go('home');
  ok('the game is one page with three agency panels in the header and no tabs', (await page.locator('#panels button').count()) === 3 && (await page.locator('[data-tab]').count()) === 0 && (await page.locator('#view #lb-inv, #view #lb-home_staff, #view #lb-ants').count()) === 0);
  await go('roster');
  ok('the employees panel holds the roster and the candidates to hire, with no scroll bars', await page.locator('#modal [role=dialog] #lb-home_staff').isVisible() && (await page.locator('#modal #lb-hire').count()) === 1 && (await page.locator('#modal .lscroll').count()) === 0 && await page.locator('#panel-roster.on').isVisible());
  await go('items');
  ok('the items panel holds the stock, the shop and the future shop one under the other', (await page.locator('#modal #lb-inv').count()) === 1 && (await page.locator('#modal #lb-shop_modern').count()) === 1 && (await page.locator('#modal #lb-shop_future').count()) === 1 && (await page.locator('#modal .subtabs, #modal [data-act=procurement]').count()) === 0);
  // a list shows five rows until the player asks for more
  await page.evaluate(() => { delete window.__game.ui.state.pager.shop_modern; window.__game.ui.render(); });
  const fiveRows = await page.locator('#lb-shop_modern .ltable tbody tr').count();
  ok('a list shows five rows by default and has a pager when there are more', fiveRows === 5 && (await page.locator('#lb-shop_modern [data-act=pgpage]').count()) === 2);
  await page.selectOption('#lb-shop_modern [data-pgsize]', '20');
  ok('the player can ask for more rows, and the pager stays so the size can be set back', (await page.locator('#lb-shop_modern .ltable tbody tr').count()) > 5 && (await page.locator('#lb-shop_modern [data-act=pgpage]').count()) === 2);
  await sub('ants');
  await go('home');
  await go('shop');
  await sub('future');
  await page.evaluate(() => { window.__game.ctx.S().energy = 100; window.__game.ui.render(); });
  ok('special equipment is locked until the energy reaches its number', (await page.locator('[data-act=cartinc][data-id=golden_apple]').count()) === 0 && (await page.locator('[data-act=cartinc][data-id=neural_chip]').count()) === 1);
  await page.evaluate(() => { window.__game.ctx.S().energy = 130; window.__game.ui.render(); });
  ok('it unlocks when the energy gets there', (await page.locator('[data-act=cartinc][data-id=golden_apple]').count()) === 1);
  // the kit: supplies are spent in the story, everything else comes home, and a rescue item is spent on a fatal trip
  const kit = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    const saved = { inv: { ...S.inv }, dispatches: S.dispatches, secretary: S.secretary };
    S.secretary = null; S.dispatches = [];
    for (const k of Object.keys(S.staff)) S.staff[k].restUntil = 0;
    const crew = Object.keys(S.staff).filter((k) => S.staff[k].hired);
    Object.assign(S.inv, { ors_pack: 20, neural_chip: 1, recall_charm: 1 });
    const trip = (staffId, items, outcome, era) => {
      const d = off.launch(era, { seed: 5, staffId, items });
      d.report.outcomeId = outcome; d.readyDay = S.clock.day;
      off.claim(d.id);
      return d.kit;
    };
    const fine = trip(crew[0], { ors_pack: 10, neural_chip: 1 }, 'perfect', 'vienna_1847');
    const rescue = trip(crew[1], { recall_charm: 1, neural_chip: 1 }, 'near_death', 'broad_street_1854');
    const out = { fine, rescue };
    S.inv = saved.inv; S.dispatches = saved.dispatches.concat(S.dispatches.filter((d) => d.claimed)); S.secretary = saved.secretary;
    for (const k of Object.keys(S.staff)) S.staff[k].restUntil = 0;
    return out;
  });
  ok('supplies are used up in the story and the rest of the kit comes home', kit.fine.lost.ors_pack === 10 && kit.fine.back.neural_chip === 1);
  ok('a fatal trip spends the rescue item and the rest of the kit comes home', kit.rescue.lost.recall_charm === 1 && kit.rescue.back.neural_chip === 1);
  // scenes: the points are requirements, equipment counts and shows, and a scene can find the traveller out
  const sc = await page.evaluate(() => {
    const b = window.__game.backend;
    const rate = (ev, staff, items, id) => { let n = 0; for (let k = 1; k <= 60; k++) if (b.runLight(ev, staff, k, items).points.find((p) => p.id === id).hit) n++; return n / 60; };
    let foundGorilla = 0, foundCloak = 0;
    // the two most conspicuous pieces of gear and the one that hides, chosen by their exposure
    const I = window.__game.D.get('items');
    const gear = Object.keys(I).filter((k) => I[k].playable && !I[k].implant && typeof I[k].exposure === 'number').sort((x, y) => I[y].exposure - I[x].exposure);
    const showy = Object.fromEntries(gear.slice(0, 2).map((k) => [k, 1])), hide = gear[gear.length - 1];
    for (let k = 1; k <= 200; k++) { if (b.runLight('leonardo_florence', 's_ning', k, showy).found) foundGorilla++; if (b.runLight('leonardo_florence', 's_ning', k, { ...showy, [hide]: 1 }).found) foundCloak++; }
    // the points are looked for among the stories, so the check does not hang on one card: a point that asks for a woman, one that asks for the chip
    const scenes = window.__game.D.get('catalog.active_events').filter((e) => e.scene);
    const findPoint = (test) => { for (const e of scenes) for (const p of e.scene.points) if (test(JSON.stringify(p.req))) return [e.id, p.id]; return null; };
    const fem = findPoint((r) => r.includes('"female"'));
    const chipAt = findPoint((r) => r === '{"item":"neural_chip"}');
    return {
      woman: fem ? rate(fem[0], 's_ning', {}, fem[1]) : null, man: fem ? rate(fem[0], 's_zhou', {}, fem[1]) : null,
      chipNeeded: chipAt ? rate(chipAt[0], 's_ning', {}, chipAt[1]) : null, chip: chipAt ? rate(chipAt[0], 's_ning', { neural_chip: 1 }, chipAt[1]) : null, foundGorilla, foundCloak,
      noKit: b.runLight('leonardo_florence', 's_ning', 5, {}).found,
    };
  });
  if (sc.woman === null) console.log('being a woman as a requirement: skipped, no story asks for it now');
  else ok('being a woman is a requirement where a point asks for it', sc.woman > 0.95 && sc.man < 0.2);
  if (sc.chip === null) console.log('the chip as the item a point asks for: skipped, no story asks for it now');
  else ok('a chip is the item a point asks for', sc.chipNeeded === 0 && sc.chip > 0.7);
  ok('equipment that shows gets the traveller found out, a cloak lowers it, and no equipment is never found out', sc.foundGorilla > 80 && sc.foundCloak < sc.foundGorilla && sc.noKit === null);
  // the antique roll is the backend's, seeded, and the chance falls to a floor
  ok('antique find is repeatable, and near in time and space beats far', await page.evaluate(() => { const b = window.__game.backend; const o = b.findOdds('broad_street_1854'); const w = (id) => o.list.find((x) => x.id === id).w; return b.findAntique('broad_street_1854', 5) === b.findAntique('broad_street_1854', 5) && o.p <= window.__game.D.get('config.office.antique_find.cap') && w('relic_faraday_london') > w('relic_lavoisier_paris') && w('relic_lavoisier_paris') > w('relic_euclid_alexandria') && !o.list.some((x) => x.id === 'relic_curie_paris'); }));
  ok('the chance of a find is a probability below the cap', await page.evaluate(() => { const b = window.__game.backend; return ['broad_street_1854', 'vienna_1847'].every((e) => { const p = b.findOdds(e).p; return p > 0.1 && p <= window.__game.D.get('config.office.antique_find.cap'); }); }));
  ok('a trip with no star finds a quarter as often as one with three', await page.evaluate(() => { const b = window.__game.backend; let a = 0, z = 0; for (let s = 1; s <= 2000; s++) { if (b.findAntique('broad_street_1854', s, [], 3)) a++; if (b.findAntique('broad_street_1854', s, [], 0)) z++; } return z > 0 && Math.abs(z / a - 0.25) < 0.08; }));
  ok('some first trips bring something back and some do not', await page.evaluate(() => { const b = window.__game.backend; let n = 0; for (let s = 1; s <= 400; s++) if (b.findAntique('broad_street_1854', s)) n++; return n > 80 && n < 400 * window.__game.D.get('config.office.antique_find.cap'); }));
  ok('the key to a place not yet held is found often enough to open it', await page.evaluate(() => { const b = window.__game.backend; let n = 0; for (let k = 1; k <= 400; k++) if (b.findAntique('broad_street_1854', k, ['pump_rust']) === 'clinic_bell') n++; return n > 30; }));
  // spares: sell all but one of each
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.antiques.push('relic_faraday_london', 'relic_faraday_london', 'relic_faraday_london'); window.__game.ui.render(); });
  const fundsC = await page.evaluate(() => window.__game.ctx.S().funds);
  await sub('ants');
  await page.click('[data-act=sellspares]');
  ok('one click sells the spares and keeps one of each', await page.evaluate((f) => { const S = window.__game.ctx.S(); return S.funds > f && S.antiques.filter((x) => x === 'relic_faraday_london').length === 1; }, fundsC));
  await sub('modern');
  // a modern supply to buy and sell, chosen by what it is, and its count before
  const M = await page.evaluate(() => { const I = window.__game.D.get('items'), T = window.__game.D.get('text.items'); const id = Object.keys(I).find((k) => I[k].playable && I[k].shop === 'modern' && I[k].kind === 'consumable'); return { id, name: T[id].name, before: window.__game.ctx.S().inv[id] || 0 }; });
  await page.click(`[data-act=cartinc][data-id=${M.id}]`);
  ok('cart pins the chosen item', (await page.locator(`.lpin [data-act=cartdec][data-id=${M.id}]`).count()) === 1);
  await page.click('[data-act=cartbuy]');
  ok('bought a modern supply', await page.evaluate((m) => window.__game.ctx.S().inv[m.id] - m.before === window.__game.D.get('items.' + m.id + '.step'), M));
  await sub('inv');
  await page.click(`[data-act=shopsell][data-id=${M.id}]`);
  // one sale gives back one step, so the stock is where it was before the purchase
  ok('sold a modern supply', (await page.evaluate((m) => window.__game.ctx.S().inv[m.id] || 0, M)) === M.before);
  await sub('future');
  ok('future goods are buyable', (await page.locator('[data-act=cartinc][data-id=radiation_shield]').count()) === 1);
  await sub('modern');
  await page.click('[data-act=lfilter][data-id=shop_modern]');
  await page.fill('#fq-shop_modern', M.name);
  ok('the shop filter narrows the list inside the panel', (await page.locator('#lb-shop_modern [data-act=cartinc]').count()) === 1);
  await page.fill('#fq-shop_modern', '');
  await page.screenshot({ path: path.join(outDir, '5_shop.png'), fullPage: true });
  await page.keyboard.press('Escape');
  ok('closing a panel gives the focus back to its header button', await page.evaluate(() => document.activeElement.id === 'panel-items'));
  // second place
  await go('home');
  await page.click('[data-act=mapz][data-id=reset]');
  await pick('vienna_general_hospital', 'vienna_1847');
  await page.screenshot({ path: path.join(outDir, '7_dispatch_vienna.png'), fullPage: true });
  ok('vienna sendable after buying its antique', !(await page.locator('[data-act=send]').isDisabled()));
  await page.keyboard.press('Escape');
  // wiki
  await tool('wiki');
  await page.waitForSelector('.wiki');
  await page.fill('#wiki-q', '斯诺');
  ok('wiki filter by text', (await page.locator('#wiki-list .wrow:not(.locked)').count()) >= 1);
  await page.locator('#wiki-list .wcat summary').first().click();
  await page.locator('#wiki-list .wrow:not(.locked)').first().click();
  await page.waitForSelector('#wiki-article h2');
  await page.locator('#wiki-article a.wl').first().click();
  await page.click('[data-act=wikiback]');
  await page.fill('#wiki-q', '');
  await page.click('#wiki-tags summary');
  const openCategories = () => page.locator('#wiki-list .wcat[open]').evaluateAll((rows) => rows.map((row) => row.dataset.cat));
  const openBefore = await openCategories();
  await page.click('[data-act=wikitag][data-id=obstetrics]');
  const taggedCategories = await page.locator('#wiki-list .wcat').evaluateAll((rows) => rows.map((row) => row.dataset.cat));
  ok('tag click keeps the expanded state of visible categories', JSON.stringify(await openCategories()) === JSON.stringify(openBefore.filter((cat) => taggedCategories.includes(cat))));
  ok('wiki tag filter', (await page.locator('#wiki-list .wcat').count()) >= 1);
  await page.fill('#wiki-q', 'zz-none');
  ok('text filter hides every category for an unmatched query', (await page.locator('#wiki-list .wcat').count()) === 0);
  await page.fill('#wiki-q', '');
  await page.click('[data-act=wikitag][data-id=""]');
  ok('clearing the filters restores all expanded categories', JSON.stringify(await openCategories()) === JSON.stringify(openBefore));
  if ((await page.locator('.wcat[data-cat=events][open]').count()) === 0) await page.click('.wcat[data-cat=events] summary');
  await page.locator('#wiki-list .wrow', { hasText: '被拒之门外' }).first().click();
  ok('model event lists formulas in dev', (await page.locator('#wiki-article').innerText()).includes('用到的公式'));
  await page.locator('#wiki-article a.wl').nth(1).click();
  await page.screenshot({ path: path.join(outDir, '9_wiki.png'), fullPage: true });
  // every catalogue event has its figure in the people of the wiki, and there are no virtual stories any more
  const peopleInfo = await page.evaluate(() => { const D = window.__game.D; const covered = new Set(D.get('encyclopedia.sections.people').flatMap((p) => p.events || [])); return { missing: D.get('catalog.events').filter((e) => !covered.has(e.id)).length, sections: Object.keys(D.get('encyclopedia.sections')).join() }; });
  ok('every catalogue event has its person in the wiki', peopleInfo.missing === 0);
  ok('the wiki has no virtual stories', !peopleInfo.sections.includes('stories') && (await page.locator('.wcat[data-cat=virtual]').count()) === 0);
  // hire, then guest mode
  await go('shop');
  await sub('hire');
  const slotsBefore = await page.evaluate(() => window.__game.ctx.S().hire.slots.map((x) => x.id));
  ok('five candidates are on offer, one row each, with their traits', slotsBefore.length === 5 && (await page.locator('#lb-hire [data-act=hire]').count()) === 5 && (await page.locator('#lb-hire .ltable tbody tr').count()) === 5 && (await page.locator('#lb-hire .ltable a.chip.tr').count()) >= 2);
  await page.locator('[data-act=hire]').first().click();
  ok('hiring one brings another so five stay on offer', await page.evaluate((before) => { const h = window.__game.ctx.S().hire.slots; return h.length === 5 && h.some((x) => !before.includes(x.id)); }, slotsBefore));
  // secretary, favor, clock and auto mode
  await sub('staff');
  await page.click('[data-act=appoint][data-id=s_zhou]');
  ok('secretary is appointed', (await page.evaluate(() => window.__game.ctx.S().secretary)) === 's_zhou');
  ok('secretary lends to travellers, not to themselves', await page.evaluate(() => { const o = window.__game.ui.office, pk = o.perks(); return JSON.stringify(o.boostOf('s_ning')) === JSON.stringify(pk.attrs) && Object.keys(o.boostOf('s_zhou')).length === 0 && o.sureOf('s_zhou').length === 0; }));
  const favor0 = await page.evaluate(() => window.__game.ctx.S().staff.s_ning.favor);
  await page.click('[data-act=gift][data-id=s_ning]');
  ok('gift raises favor', (await page.evaluate(() => window.__game.ctx.S().staff.s_ning.favor)) > favor0);
  await go('home');
  await page.selectOption('[data-clk=speed]', '3');
  ok('picking a speed while paused leaves the clock paused', (await page.evaluate(() => window.__game.ctx.S().clock.speed)) === 0);
  await setClockPlaying(true);
  ok('play starts at the selected speed', (await page.evaluate(() => window.__game.ctx.S().clock.speed)) === 4);
  await page.locator('body').evaluate(() => document.activeElement.blur());
  const day0 = await page.evaluate(() => window.__game.ctx.S().clock.day);
  await page.waitForTimeout(1500);
  ok('clock runs at speed', (await page.evaluate(() => window.__game.ctx.S().clock.day)) > day0);
  await page.keyboard.press('Space');
  const day1 = await page.evaluate(() => window.__game.ctx.S().clock.day);
  await page.waitForTimeout(1200);
  ok('space pauses the clock', (await page.evaluate(() => window.__game.ctx.S().clock.day)) === day1);
  // every employee has a wiki page once hired or on offer
  const offerId = await page.evaluate(() => window.__game.ctx.S().hire.slots[0].id);
  if (offerId) { await sub('hire'); await page.click(`.ltable a.wl[data-act=staffopen][data-id="${offerId}"]`); await page.click(`#modal a.wl[data-act=wiki][data-id="staff:${offerId}"]`); await page.waitForSelector('.wiki'); ok('a candidate on offer already has a wiki page', (await page.locator('#wiki-article h2').count()) === 1); await page.keyboard.press('Escape'); }
  const gid = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    const slot = S.hire.slots[0];
    S.funds = Math.max(S.funds, 500);
    off.hire(slot.id);
    g.ui.render();
    return slot.id;
  });
  await sub('staff');
  await page.click(`#modal a.wl[data-act=staffopen][data-id="${gid}"]`);
  await page.click(`#modal a.wl[data-act=wiki][data-id="staff:${gid}"]`);
  await page.waitForSelector('.wiki');
  ok('a hired employee has a wiki page', (await page.locator('#wiki-article h2').count()) === 1);
  await page.keyboard.press('Escape');
  // a recall stops the trip where it is and pays a share, only one employee can be in a place, and the offer changes every seven days
  const rc = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    S.staff.s_ning.restUntil = 0; S.staff.s_arjun.restUntil = 0;
    // a place with a long stay, so that two days in the traveller is still away and can be called back
    const era = 'sun_yat_sen_1924';
    const d = off.launch(era, { seed: 5, staffId: 's_ning', items: {} });
    const second = off.launch(era, { seed: 6, staffId: 's_arjun', items: {} });
    S.clock.day += 2;
    const fav = S.staff.s_ning.favor;
    d.report.outcomeId = 'modest';
    const r = off.recall(d.id);
    const b = g.backend;
    const res = { launched: !!d, secondBlocked: second === null, ok: r.ok, share: d.paid && d.paid.share, recalled: d.recalled, favorDown: S.staff.s_ning.favor < fav,
      stay: b.recallRefused('s_ning', 1, 'stay_and_gifts'), other: b.recallRefused('s_ning', 1, 'modest') };
    return res;
  });
  ok('only one employee can be in a place at a time', rc.launched && rc.secondBlocked);
  ok('a recall brings them home with part of the pay and the story stops', rc.ok && rc.recalled && rc.share > 0 && rc.share < 1 && rc.favorDown);
  ok('someone who decided to stay refuses a recall and anyone else comes', rc.stay === true && rc.other === false);
  const offerBefore = await page.evaluate(() => window.__game.ctx.S().hire.slots.map((x) => x.id).join());
  await page.evaluate(() => { window.__game.ctx.S().clock.day += 8; });
  await closeAll();
  await page.selectOption('[data-clk=speed]', '1');
  await setClockPlaying(true);
  await page.waitForTimeout(800);
  await setClockPlaying(false);
  ok('the offer is replaced every seven days', await page.evaluate((before) => window.__game.ctx.S().hire.slots.map((x) => x.id).join() !== before, offerBefore));
  ok('the navigation bar shows funds, wages per day and energy', (await page.locator('#navrow #res .rv').count()) === 2 && (await page.locator('#navrow #res-funds').innerText()).includes('−'));
  // stars: time energy is paid only for stars above the best of the place, funds every time
  const sr = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    const era = 'vienna_1847';
    S.dispatches = S.dispatches.filter((d) => d.claimed);
    for (const k of Object.keys(S.staff)) S.staff[k].restUntil = 0;
    const crew = Object.keys(S.staff).filter((k) => S.staff[k].hired && S.secretary !== k);
    const keepSecretary = S.secretary; S.secretary = null;
    delete S.stars[era];
    const run = (stars, staff) => {
      const d = off.launch(era, { seed: 11 + stars, staffId: staff, items: {} });
      d.stars = stars; d.readyDay = S.clock.day;
      const before = S.energy;
      off.claim(d.id);
      return { gain: S.energy - before, best: S.stars[era], newBest: d.newBest };
    };
    const a = run(2, crew[0]); const b = run(2, crew[1]); const c = run(3, crew[2]);
    S.secretary = keepSecretary;
    return { a, b, c, base: g.D.get('config.stars.energy_base.' + era) };
  });
  ok('two stars pay half of the base energy', sr.a.gain === Math.round(sr.base / 2) && sr.a.best === 2 && sr.a.newBest === true);
  ok('the same stars again pay no energy, so a place cannot be farmed', sr.b.gain === 0 && sr.b.newBest === false);
  ok('the third star pays the other half', sr.c.gain === Math.round(sr.base / 2) && sr.c.best === 3);
  await go('home');
  await openFilter();
  await page.selectOption('#map-star', '3');
  ok('the star filter keeps only places with that many stars', await page.evaluate(() => [...document.querySelectorAll('svg.map .pt')].length >= 1 && [...document.querySelectorAll('svg.map .pt')].length <= 3));
  await page.selectOption('#map-star', '');
  await go('shop');
  const pk = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    const free = ['broad_street_1854', 'vienna_1847'];
    const keep = { visited: S.visited, trips: S.trips };
    const [id] = off.hiredIds();
    S.visited = [free[1]]; S.trips = [];
    const first = off.pickPlace(id, free);
    S.visited = [...free];
    S.trips = [{ staffId: id, place: free[0] }];
    const rotation = off.pickPlace(id, free);
    Object.assign(S, keep);
    return { first, rotation };
  });
  ok('auto sends to an unexplored place first', pk.first.rule === 'unexplored' && pk.first.eraId === 'broad_street_1854');
  ok('auto rotates to the least tried place', pk.rotation.rule === 'rotation' && pk.rotation.eraId === 'vienna_1847');
  const training = await page.evaluate(() => {
    const { ctx, D, ui } = window.__game;
    const off = ui.office, s = ctx.S();
    const id = s.founder.id, keep = structuredClone(s.staff[id]);
    const attr = D.get('staff.attributes').find((k) => ctx.backend.staffBase(id)[k] < ctx.backend.staffAttrMax);
    const before = ctx.backend.staffBase(id)[attr];
    s.staff[id].storyBests = { fixture: D.get('config.office.stars_per_point') - 1 };
    const chosen = off.setTraining(id, attr);
    const grown = off.grow(id, 'chekhov_badenweiler', 1, 1);
    const after = ctx.backend.staffBase(id)[attr];
    s.staff[id] = keep;
    ctx.save();
    return chosen && grown === attr && after === before + 1;
  });
  ok('personal best stars grow the selected attribute', training);
  await setClockPlaying(false);
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.funds = 400; for (const k of Object.keys(S.staff)) S.staff[k].favor = 0.5; });
  const hiredN = await page.evaluate(() => Object.values(window.__game.ctx.S().staff).filter((x) => x.hired).length);
  await page.click('[data-act=fire][data-id=s_arjun]');
  ok('an employee can be let go', (await page.evaluate(() => Object.values(window.__game.ctx.S().staff).filter((x) => x.hired).length)) === hiredN - 1);
  // the founder is on a later page of the staff list, so the click is sent as the button would send it
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'fire'; b.dataset.id = 's_founder'; document.getElementById('view').appendChild(b); b.click(); b.remove(); });
  ok('the founder cannot be let go', await page.evaluate(() => window.__game.ctx.S().staff.s_founder.hired));
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.staff.s_arjun.hired = true; });
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.locks = S.locks.filter((x) => x !== 'clinic_bell'); if (!S.antiques.includes('clinic_bell')) S.antiques.push('clinic_bell'); S.antiques.push('relic_newton_cambridge', 'relic_newton_cambridge'); S.funds = 150; });
  await page.locator('[data-clk=auto]').dispatchEvent('click');
  await page.selectOption('[data-clk=speed]', '3');
  await setClockPlaying(true);
  const claimedBefore = await page.evaluate(() => window.__game.ctx.S().dispatches.filter((d) => d.claimed).length);
  await page.waitForFunction((b) => window.__game.ctx.S().dispatches.filter((d) => d.claimed).length > b, claimedBefore, { timeout: 60000 });
  ok('auto mode dispatches and claims by itself', true);
  // a report claimed in the same step can lift the funds over the reserve, so they are made short again after the claim and the spares are awaited
  await page.evaluate(() => { window.__game.ctx.S().funds = 150; });
  const sparesSold = await page.waitForFunction(() => window.__game.ctx.S().antiques.filter((x) => x === 'relic_newton_cambridge').length === 1, null, { timeout: 15000 }).then(() => true, () => false);
  ok('auto mode anchors a found antique and sells spares when funds are short', sparesSold && await page.evaluate(() => { const S = window.__game.ctx.S(); return S.locks.includes('clinic_bell') && S.locks.includes('relic_newton_cambridge'); }));
  await go('shop');
  await page.click('[data-act=appoint][data-id=s_zhou]');
  await page.locator('[data-clk=auto]').dispatchEvent('click');
  await setClockPlaying(false);
  ok('hired after recruit', (await page.evaluate(() => Object.entries(window.__game.ctx.S().staff).filter(([k, x]) => x.hired && !window.__game.D.get('staff.staff.' + k)?.dev_only).length)) === 6);
  // the game so far was played with the drafts shown, and a page without them does not know their places, so the trips to them are taken out of the save first
  await page.evaluate(() => { const g = window.__game, S = g.ctx.S(), D = g.D; const draft = new Set(D.get('config.eras').filter((id) => D.get('era_raw.' + id).metadata.status === 'draft')); S.dispatches = S.dispatches.filter((d) => !draft.has(d.eraId)); S.visited = S.visited.filter((x) => !draft.has(x)); if (S.trips) S.trips = S.trips.filter((x) => !draft.has(x.place)); for (const k of draft) delete S.stars[k]; g.ctx.save(); });
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh&drafts`);
  await page.waitForSelector('.lead');
  // settings, music and effects
  // the time axis zooms around the pointer and slides when dragged, and its marks are plain dots
  await go('home');
  await page.waitForSelector('svg.axis');
  ok('map and axis marks have no rings', (await page.locator('svg .pt .ring').count()) === 0);
  await openFilter();
  await page.locator('svg.axis').scrollIntoViewIfNeeded();
  const axBox = await page.locator('svg.axis').boundingBox();
  const winBefore = await page.evaluate(() => { const m = window.__game.ui.state.map; return m.to - m.from; });
  await page.mouse.move(axBox.x + axBox.width * 0.8, axBox.y + axBox.height / 2);
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(150);
  const winAfter = await page.evaluate(() => { const m = window.__game.ui.state.map; return m.to - m.from; });
  ok('wheel on the axis narrows the window', winAfter < winBefore);
  ok('the year fields follow the wheel', await page.evaluate(() => { const m = window.__game.ui.state.map; return Number(document.getElementById('map-from').value) === m.from && Number(document.getElementById('map-to').value) === m.to; }));
  const fromBefore = await page.evaluate(() => window.__game.ui.state.map.from);
  await page.mouse.move(axBox.x + axBox.width * 0.5, axBox.y + axBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(axBox.x + axBox.width * 0.4, axBox.y + axBox.height / 2, { steps: 5 });
  await page.mouse.up();
  ok('dragging the axis slides the window', (await page.evaluate(() => window.__game.ui.state.map.from)) !== fromBefore);
  await tool('settings');
  ok('settings page has five sections', (await page.locator('.settings h3').count()) === 5);
  ok('the idle pause is in the settings and not in the top bar', (await page.locator('#clock [data-clk=idle]').count()) === 0 && (await page.locator('.settings [data-idle-pause]').count()) === 1);
  await page.locator('.settings [data-idle-pause]').check();
  ok('the idle pause setting is kept with the clock in the save', await page.evaluate(() => window.__game.ctx.S().clock.pauseWhenIdle === true));
  await page.locator('.settings [data-idle-pause]').uncheck();
  ok('the home button is a plain button', !(await page.locator('#home-complete').getAttribute('class') || '').includes('primary'));
  await page.selectOption('[data-set=theme]', 'dark');
  ok('dark theme is applied', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  await page.selectOption('[data-set=theme]', 'auto');
  ok('auto theme clears the attribute', (await page.evaluate(() => document.documentElement.dataset.theme)) === undefined);
  await page.locator('[data-set=music_volume]').fill('0.2');
  ok('volume slider is saved', (await page.evaluate(() => window.__game.ctx.settings.get('music_volume'))) === 0.2);
  const resetStyle = await page.locator('.settings [data-act=reset]').evaluate((el) => ({ color: getComputedStyle(el).color, border: getComputedStyle(el).borderTopColor }));
  ok('clear save has a red label and border', resetStyle.color === 'rgb(179, 56, 44)' && resetStyle.color === resetStyle.border);
  await page.keyboard.press('Escape');
  if (await page.evaluate(() => window.__game.ctx.audio.state.playing)) await page.click('[data-music=toggle]');
  await page.click('[data-music=toggle]');
  await page.waitForFunction(() => window.__game.ctx.audio.state.playing && !window.__game.ctx.audio.state.loading, null, { timeout: 8000 });
  ok('music plays without an error', (await page.evaluate(() => window.__game.ctx.audio.state.error)) === null);
  await page.click('[data-music=next]');
  await page.waitForFunction(() => !window.__game.ctx.audio.state.loading, null, { timeout: 8000 });
  ok('next piece loads', (await page.evaluate(() => window.__game.ctx.audio.state.error)) === null);
  await page.click('[data-music=toggle]');
  ok('music pauses', (await page.evaluate(() => window.__game.ctx.audio.state.playing)) === false);
  await go('items');
  await page.reload();
  await page.waitForSelector('#modal #lb-inv');
  ok('a refresh gives back the open panel', await page.evaluate(() => window.__game.ui.state.modal?.kind) === 'items');
  await tool('settings');
  await page.reload();
  await page.waitForSelector('.settings');
  ok('a refresh restores the settings dialog', await page.evaluate(() => window.__game.ui.state.modal?.kind) === 'settings');
  await page.click('[data-act=sfxtry][data-id=send]');
  ok('paused music stays paused after refresh and a click', await page.evaluate(() => !window.__game.ctx.audio.state.playing && !window.__game.ctx.settings.get('music_autostart') && window.__game.ctx.settings.get('music_volume') === 0.2));
  await page.screenshot({ path: path.join(outDir, '9_settings.png'), fullPage: true });
  await go('home');
  ok('guest has the three panels and three tools', (await page.locator('#panels button').count()) === 3 && (await page.locator('#tools [data-act=modalopen]').count()) === 3);
  await tool('wiki');
  await page.waitForSelector('.wiki');
  {
    // a player, on a page of their own with a save of their own, sees only the stories that are turned on, and their places, antiques and start
    const solo = await browser.newContext();
    const p2 = await solo.newPage();
    await p2.goto(`http://127.0.0.1:${port}/index.html?lang=zh`);
    await p2.waitForFunction(() => window.__game && window.__game.D);
    const shown = await p2.evaluate(() => { const D = window.__game.D, S = window.__game.ctx.S(); const evs = D.get('catalog.events'); const ids = new Set(evs.map((e) => e.id)); return { all: evs.every((e) => e.ready && !e.draft), eras: D.get('config.eras').every((id) => evs.some((e) => e.era === id)), relics: Object.values(D.get('antiques.antiques')).every((a) => ids.has(a.event) || !a.event), start: S.locks.every((x) => ids.has(x.replace('relic_', ''))), n: evs.length }; });
    await p2.evaluate(async () => {
      const { ctx, ui } = window.__game;
      ctx.S().welcomed = true;
      ctx.S().locks.push('relic_mozart_requiem_vienna');
      ui.state.modal = null;
      ui.render();
      await ctx.save();
    });
    await p2.click('#tools [data-id=wiki]');
    await p2.click('#wiki-list .wcat[data-cat=people] summary');
    await p2.click('#wiki-list [data-id="people:mozart"]');
    ok('the wiki opens Mozart from his released episode', await p2.locator('#wiki-article [data-id="events:c:mozart_requiem_vienna"]').isVisible()
      && await p2.locator('#wiki-article [data-id="events:c:mozart_prague"]').count() === 0);
    await p2.addInitScript(() => {
      const hist = ['people:mozart', 'events:c:mozart_prague'];
      sessionStorage.setItem('teleporter_ui_state', JSON.stringify({
        modal: { kind: 'wiki' }, wiki: { hist, pos: 1, cur: hist[1] },
      }));
    });
    await p2.reload();
    await p2.waitForSelector('#wiki-article [data-id="events:c:mozart_requiem_vienna"]');
    ok('restoring a wiki skips the missing episode', await p2.locator('[data-act=wikiback]').isDisabled()
      && await p2.locator('[data-act=wikifwd]').isDisabled());
    await p2.click('#modal .mclose');
    ok('closing the restored wiki gives the page back', await p2.locator('#modal .modalbg').count() === 0);
    await p2.evaluate(() => {
      const { ctx, ui } = window.__game;
      const s = ctx.S();
      for (const [id, employee] of Object.entries(s.staff)) employee.hired = id === s.founder.id;
      s.hire = { ...s.hire, next: s.clock.day + 1, slots: [{ id: 's_ning' }] };
      ui.render();
    });
    await p2.click('#panel-roster');
    const trait = p2.locator('#modal [data-id="traits:patient"][data-tip]');
    await trait.hover();
    const tooltipAboveProcurement = await p2.locator('#tip').evaluate((tip) => {
      const box = tip.getBoundingClientRect();
      if (!box.width || getComputedStyle(tip).pointerEvents !== 'none') return false;
      tip.style.pointerEvents = 'auto';
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      tip.style.pointerEvents = '';
      return top === tip;
    });
    ok('a trait tooltip is above the hiring dialog without intercepting clicks', tooltipAboveProcurement);
    await trait.click();
    ok('an unavailable trait shows its own locked state instead of the last article', await p2.evaluate(() => {
      const { D, ui } = window.__game;
      return ui.state.wiki.cur === 'traits:patient'
        && document.getElementById('wiki-article')?.textContent === D.get('text.ui.enc.locked_text');
    }));
    await p2.click('#modal .mclose');
    ok('closing the trait article returns to hiring', await p2.locator('#modal #lb-hire').isVisible());
    await solo.close();
    ok('without dev only the stories turned on are in the game, with their places, antiques and start', shown.all && shown.eras && shown.relics && shown.start && shown.n >= 1);
  }
  ok('guest wiki has no model categories', (await page.locator('.wcat[data-cat=formulas]').count()) === 0);
  ok('guest sees locked rows and no hidden marks', (await page.locator('.wrow.locked').count()) > 0 && !(await page.locator('#wiki-list').innerText()).includes('(hidden)'));
  await page.screenshot({ path: path.join(outDir, '10_wiki_guest.png'), fullPage: true });
  await go('home');
  ok('guest map draws only anchored places', await page.evaluate(() => { const S = window.__game.ctx.S(); const pins = document.querySelectorAll('svg.map .pt').length; return pins >= 2 && pins <= S.locks.length; }) && !(await page.locator('svg.map').innerHTML()).includes('牛顿'));
  await page.evaluate(() => { const S = window.__game.ctx.S(); window.__saved_visited = S.visited; S.visited = []; window.__game.ui.render(); });
  ok('an anchored place nobody has been to is a question mark but can be picked', (await page.locator('svg.map .pt text').first().textContent()).includes('?') && await page.evaluate(() => { window.__game.ui.state.modal = { kind: 'dispatch' }; window.__game.ui.render(); document.querySelector('#modal'); return 1; }) === 1 && (await page.locator('#modal [data-act=send]').count()) === 1);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.__game.ctx.S().visited = window.__saved_visited; window.__game.ui.render(); });
  // a catalogue relic reveals its event on the map and in the wiki, but nobody can be sent there
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.funds = 5000; window.__game.ctx.save(); });
  await go('shop');
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.antiques.push('relic_newton_cambridge'); S.locks.push('relic_newton_cambridge'); window.__game.ui.render(); });
  await go('home');
  await page.waitForSelector('svg.map');
  await page.evaluate(() => { const m = window.__game.ui.state.map; m.z = 1; m.cx = 180; m.cy = 71; window.__game.ui.render(); });
  await page.click('.map [data-id=london_soho] .hit', { force: true });
  ok('a relic puts its event in the list of its place', (await page.locator('#modal .evrow[data-id=newton_cambridge]').count()) === 1);
  await page.click('#modal .evrow[data-id=newton_cambridge]');
  await page.keyboard.press('Escape');
  // typing in the year box while the clock runs a trip must not be interrupted by the redraw of the page
  await page.evaluate(() => { const g = window.__game, S = g.ctx.S(); S.dispatches = S.dispatches.filter((d) => d.claimed); for (const k of Object.keys(S.staff)) S.staff[k].restUntil = 0; g.ui.office.launch('broad_street_1854', { seed: 3, staffId: 's_ning', items: {} }); S.clock.speed = 1; g.ui.render(); });
  await openFilter();
  await page.click('#map-from', { clickCount: 3 });
  await page.keyboard.type('1850', { delay: 450 });
  ok('digits typed in the year box stay in order while the clock runs', (await page.locator('#map-from').inputValue()) === '1850');
  await setClockPlaying(false);
  await page.fill('#map-from', '-5000');
  await page.evaluate(() => { const S = window.__game.ctx.S(); S.dispatches = S.dispatches.filter((d) => d.claimed); window.__game.ui.render(); });
  // the open filter panel lies over a part of the map, so it is folded before a pin is clicked
  await page.evaluate(() => { window.__game.ui.state.map.filterOpen = false; window.__game.ui.render(); });
  await pick('london_soho', 'newton_cambridge');
  ok('an anchored catalogue event shows its card and can be gone to', (await page.locator('.lbox').filter({ hasText: '牛顿' }).count()) >= 1 && !(await page.locator('[data-act=send]').isDisabled()));
  await page.click('[data-act=send]');
  await page.waitForSelector('.pend-away');
  await page.evaluate(() => { const S = window.__game.ctx.S(); for (const d of S.dispatches.filter((x) => !x.claimed)) d.readyDay = S.clock.day; window.__game.ui.render(); });
  await page.waitForSelector('[data-act=claim]');
  await page.click('[data-act=claim]');
  const storySources = page.locator('.reportbox [data-act=wiki][data-id="events:c:newton_cambridge"]');
  await storySources.waitFor();
  // a small story is told by the same report as a model: one record with the lines of getting in, the sync points on their days and the scene
  ok('the Newton report is one record with getting in, the points and the scene', (await page.locator('.reportbox .tl').count()) === 1 && (await page.locator('.reportbox .participation').count()) === 0 && (await page.locator('.reportbox .tl li.travel').count()) >= 4 && await page.evaluate(() => {
    const { D, ctx, ui } = window.__game;
    const trip = ctx.S().dispatches.find((d) => d.id === ui.state.modal.id);
    if (!trip.report.journey.accepted) return !trip.report.vignette;
    const passage = D.get('text.catalog.newton_cambridge.vignettes.' + trip.report.vignette);
    return document.body.textContent.includes(passage);
  }));
  await storySources.click();
  ok('the Newton report links to its historical sources', await page.getByText(/Royal Society MS\/142|英国皇家学会 MS\/142/).isVisible());
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tool('wiki');
  await page.fill('#wiki-q', '月亮');
  ok('relic unlocked the event article', (await page.locator('#wiki-list .wrow:not(.locked)').count()) === 1);
  await go('shop');
  await sub('future');
  ok('guest sees the future shop and its goods', (await page.locator('[data-act=cartinc][data-id=radiation_shield]').count()) === 1);
  // English, language switch and fallback
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=en&drafts`);
  await page.waitForSelector('.lead');
  // the page title is the name of the game and its version, set in main.js
  ok('English title', (await page.title()) === await page.evaluate(() => { const m = window.__game.D.get('config.meta'); return `${m.app} · v${m.version}`; }));
  ok('English panel label', (await page.locator('#panel-roster').textContent()).includes('Employees'));
  await go('home');
  await page.waitForSelector('svg.map');
  await openFilter();
  await page.fill('#map-from', '-500');
  ok('English BC format', (await page.locator('#map-fromtxt').innerText()) === '500 BC');
  await page.fill('#map-from', '1840');
  await tool('wiki');
  await page.waitForSelector('.wiki');
  ok('English wiki lists categories', (await page.locator('.wcat summary').first().innerText()).length > 0);
  // follow browser is the default, a switch keeps the page and the state
  await tool('settings');
  ok('follow browser is offered and selected by default', (await page.evaluate(() => localStorage.getItem('teleporter_lang'))) === null && (await page.locator('#lang').inputValue()) === 'en');
  ok('language is the first row of the settings page', (await page.locator('.settings .srow').first().locator('#lang').count()) === 1);
  await tool('about');
  ok('about page has the disclaimer', (await page.locator('.about h3').allInnerTexts()).includes('Disclaimer'));
  ok('about page has jump links and no second title', (await page.locator('.about .jumps a').count()) >= 5 && (await page.locator('.about h2').count()) === 0);
  const { app, version, released } = await page.evaluate(() => window.__game.D.get('config.meta'));
  const versionLine = await page.locator('.about-version').innerText();
  ok('about header shows the version and date', app && [version, released].every((value) => versionLine.includes(value)) && !versionLine.includes('T00'));
  ok('about page names the purpose without a family reason', !(await page.locator('.about').innerText()).toLowerCase().includes('wife') && (await page.locator('.about').innerText()).includes('Life Matters'));
  await tool('wiki');
  await page.click('.wcat[data-cat=people] summary');
  await page.locator('#wiki-list .wrow', { hasText: 'John Snow' }).first().click();
  await page.waitForSelector('#wiki-article h2');
  await page.fill('#wiki-q', 'Snow');
  await tool('settings');
  await Promise.all([page.waitForNavigation(), page.selectOption('#lang', 'zh')]);
  await page.waitForSelector('.settings');
  ok('switching language keeps the settings pop-up open', (await page.locator('#modal .settings').count()) === 1);
  await tool('wiki');
  await page.waitForSelector('.wiki');
  ok('switching language keeps the article', (await page.locator('#wiki-article h2').innerText()).includes('斯诺'));
  ok('switching language keeps the filter text and the open category', (await page.locator('#wiki-q').inputValue()) === 'Snow' && (await page.evaluate(() => window.__game.ui.state.wiki.openCats.people)) === true);
  ok('switching to Chinese sticks', (await page.evaluate(() => localStorage.getItem('teleporter_lang'))) === 'zh' && (await page.locator('#panel-roster').textContent()).includes('员工'));
  await tool('settings');
  await Promise.all([page.waitForNavigation(), page.selectOption('#lang', 'auto')]);
  await page.waitForSelector('.settings');
  ok('choosing follow browser clears the saved choice', (await page.evaluate(() => localStorage.getItem('teleporter_lang'))) === null && (await page.locator('#lang').inputValue()) === 'auto');
  const frCtx = await browser.newContext({ locale: 'fr-FR' });
  const frPage = await frCtx.newPage();
  await frPage.goto(`http://127.0.0.1:${port}/index.html`);
  await frPage.waitForSelector('.lead');
  ok('French regional browser tag uses French navigation', (await frPage.locator('#panel-roster').textContent()).includes('Employés') && await frPage.locator('html').getAttribute('lang') === 'fr');
  await frPage.goto(`http://127.0.0.1:${port}/index.html?lang=zh-TW&drafts`);
  await frPage.waitForSelector('.lead');
  ok('Traditional Chinese URL overrides the browser', (await frPage.locator('#panel-roster').textContent()).includes('員工') && await frPage.locator('html').getAttribute('lang') === 'zh-Hant');
  await frPage.goto(`http://127.0.0.1:${port}/index.html?lang=de`);
  await frPage.waitForSelector('.lead');
  ok('unsupported URL code still follows the browser', (await frPage.locator('#panel-roster').textContent()).includes('Employés'));
  await frCtx.close();
  // a click that spans several ticks of the clock must still land
  await page.goto(`http://127.0.0.1:${port}/index.html?lang=en&drafts`);
  await page.waitForSelector('.lead');
  await page.selectOption('[data-clk=speed]', '3');
  await setClockPlaying(true);
  const tabBox = await page.locator('#panel-roster').boundingBox();
  await page.mouse.move(tabBox.x + tabBox.width / 2, tabBox.y + tabBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1300);
  await page.mouse.up();
  ok('a slow click on a panel button is not lost to the clock', (await page.evaluate(() => window.__game.ui.state.modal?.kind)) === 'roster');
  await setClockPlaying(false);
  // the log scrolls, is read from the kept summaries, and a place lists the trips that came home from it
  await go('home');
  const lg = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S();
    const claimed = S.dispatches.filter((d) => d.claimed);
    return { claimed: claimed.length, trips: (S.trips || []).length, paged: !!document.querySelector('#view table.logtable:not(.pending)') && !!document.querySelector('#view [data-act=pgpage]'), size: (window.__game.ui.state.pager.log || {}).size, place: claimed.length ? claimed[claimed.length - 1].eraId : null, rows: document.querySelectorAll('.logtable:not(.pending) tbody tr').length, perPlace: Math.max(0, ...Object.values(claimed.reduce((a, d) => ((a[d.eraId] = (a[d.eraId] || 0) + 1), a), {}))) };
  });
  ok('the log is a table with a pager', lg.paged);
  await page.locator('.home-split').screenshot({ path: path.join(outDir, '11_home_split.png') });
  ok('the two halves under the map stay inside the page, the buttons of the log whole', await page.evaluate(() => { const box = document.querySelector('.home-split').getBoundingClientRect(); const inside = [...document.querySelectorAll('.home-split .pager, .home-split .log-actions')].every((el) => el.getBoundingClientRect().right <= box.right + 1); const whole = [...document.querySelectorAll('.home-split .log-actions')].every((el) => el.scrollWidth <= el.parentElement.clientWidth + 1); return inside && whole; }));
  ok('every finished trip has a summary that is kept', lg.claimed > 0 && lg.trips >= lg.claimed);
  ok('the log shows a page of the summaries, not only the stored reports', lg.rows === Math.min(lg.size, lg.trips));
  // a place keeps its best reports and its latest ones, config.office.keep_best and keep_latest
  const keepMax = await page.evaluate(() => { const O = window.__game.D.get('config.office'); return O.keep_best + O.keep_latest; });
  ok('at most the best and the latest reports are stored for a place', lg.perPlace <= keepMax);
  // paging: 25 trips make three pages of ten, the last with five
  const pg = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S();
    const keep = S.trips;
    S.trips = Array.from({ length: 25 }, (_, i) => ({ id: 'd' + (900 + i), place: 'broad_street_1854', light: false, staffId: 's_ning', stars: 1, day: i, back: i, outcome: 'success' }));
    g.ui.state.pager.log = { size: 10, page: 0 }; g.ui.render();
    const rows = () => document.querySelectorAll('.logtable:not(.pending) tbody tr').length;
    const out = { first: rows() };
    document.querySelector('[data-act=pgpage][data-id="log:next"]').click(); out.second = rows();
    document.querySelector('[data-act=pgpage][data-id="log:next"]').click(); out.third = rows();
    out.nextOff = document.querySelector('[data-act=pgpage][data-id="log:next"]').disabled;
    S.trips = keep; g.ui.state.pager.log = { size: 50, page: 0 }; g.ui.render();
    return out;
  });
  ok('the log pages by ten, then ten, then the rest', pg.first === 10 && pg.second === 10 && pg.third === 5 && pg.nextOff);
  const hist = await page.evaluate((place) => {
    const g = window.__game;
    const ev = g.D.get('catalog.events').find((e) => e.id === place);
    return { n: g.ui.office.tripsOf(place).length, html: ev ? g.ui.X.storyFor({ catalog: true, id: place }) : g.ui.X.storyFor({ id: place }) };
  }, lg.place);
  ok('the story of a place lists the trips that came home from it', hist.n > 0 && hist.html.includes('class="trips"'));
  // Favor affects outcomes. Growth counts improvements to personal bests.
  const fv = await page.evaluate(() => {
    const g = window.__game, b = g.backend, off = g.ui.office, D = g.D;
    const ids = D.get('catalog.events').map((e) => e.id).slice(0, 60);
    const mean = (favor) => { let n = 0, s = 0; for (const e of ids) for (let seed = 1; seed <= 6; seed++) { s += b.runLight(e, 's_ning', seed, {}, favor).stars; n++; } return s / n; };
    const low = mean(0), high = mean(1);
    const sf = g.ctx.S().staff.s_ning;
    const previous = { bests: sf.storyBests, growth: sf.growth };
    sf.storyBests = Object.fromEntries(ids.slice(0, 7).map((id, index) => [id, [5, 3][index] ?? 4]));
    sf.growth = {};
    const base = b.staffBase('s_ning');
    const got = [1, 1, 2].map((stars) => off.grow('s_ning', ids[7], stars, 11));
    const total = off.growthStars('s_ning');
    const after = b.staffBase('s_ning');
    const diff = Object.keys(after).filter((k) => after[k] !== base[k]);
    const growth = sf.growth;
    sf.storyBests = previous.bests; sf.growth = previous.growth;
    return { low, high, got, diff, attr: got[2], growth, total };
  });
  ok('a favored employee does better than one who is not', fv.high > fv.low);
  ok('30 personal best stars give one point and repeated results do not count', fv.total === 30 && fv.got[0] === null && fv.got[1] === null && !!fv.got[2] && fv.diff.length === 1 && fv.diff[0] === fv.attr && fv.growth[fv.attr] === 1);
  // the mood changes every attribute by up to a fifth, and a reward costs a day of wages and adds ten to the mood
  const md = await page.evaluate(() => {
    const g = window.__game, b = g.backend, off = g.ui.office, S = g.ctx.S();
    const lo = b.staffStats('s_ning', 0), mid = b.staffStats('s_ning', 0.5), hi = b.staffStats('s_ning', 1);
    const id = off.hiredIds()[0], n = off.hiredIds().length;
    S.funds = 1000; const f0 = S.staff[id].favor; S.staff[id].favor = 0.5;
    const cost = off.giftCost();
    off.gift(id);
    const r = { lo: lo.wit / mid.wit, hi: hi.wit / mid.wit, cost, paid: 1000 - S.funds, mood: S.staff[id].favor - 0.5, want: Math.round(off.wageOf(n) / n) };
    S.staff[id].favor = f0;
    return r;
  });
  ok('full mood adds a fifth to the attributes and none takes a fifth away', Math.abs(md.hi - 1.2) < 1e-9 && Math.abs(md.lo - 0.8) < 1e-9);
  ok('a reward costs a day of the wages of that person and adds ten to the mood', md.paid === md.cost && md.cost === md.want && Math.abs(md.mood - 0.1) < 1e-9);
  // the record of one person opens as a pop-up from the tally of stars, and a trip can be archived and brought back
  await go('shop');
  const starsLink = page.locator('.tallylink').first();
  const staffStars = await starsLink.innerText();
  await starsLink.click();
  ok('the total stars open the employee record with the same total and the attribute chart', /^★ \d+$/.test(staffStars) && (await page.locator('#modal .tally').innerText()) === staffStars && (await page.locator('#modal #lb-staff_trips').count()) === 1 && (await page.locator('#modal svg.radar .area').count()) === 1);
  await page.keyboard.press('Escape');
  await go('home');
  const ar = await page.evaluate(() => {
    const g = window.__game, S = g.ctx.S(), off = g.ui.office;
    const rows = () => document.querySelectorAll('.logtable:not(.pending) tbody tr').length;
    const before = rows();
    // a trip whose report is still stored, so that keeping it can be seen
    const id = S.dispatches.filter((d) => d.claimed && S.trips.some((x) => x.id === d.id && !x.archived))[0].id;
    off.archive([id]); g.ui.render();
    const hidden = rows();
    g.ui.state.showArchived = true; g.ui.render();
    const shown = rows(), dim = document.querySelectorAll('.logtable tr.archived').length;
    off.restore([id]); g.ui.state.showArchived = false; g.ui.render();
    return { before, hidden, shown, dim, back: rows(), kept: S.dispatches.some((d) => d.id === id) };
  });
  ok('an archived trip leaves the log, shows dimmed on request, and comes back', ar.hidden === ar.before - 1 && ar.shown === ar.before && ar.dim === 1 && ar.back === ar.before);
  ok('archiving keeps the report', ar.kept === true);
  // wages: paid per whole day for everyone hired, rising with the headcount, and an empty purse costs favor
  const wg = await page.evaluate(() => {
    const g = window.__game, o = g.ui.office, S = g.ctx.S();
    S.funds = 1000; S.wageDay = Math.floor(S.clock.day);
    S.clock.day += 3; o.advance(0);
    const paid = 1000 - S.funds;
    const f0 = o.hiredIds().map((id) => S.staff[id].favor);
    S.funds = 0; S.clock.day += 1; o.advance(0);
    const f1 = o.hiredIds().map((id) => S.staff[id].favor);
    const n = o.hiredIds().length;
    return { paid, want: 3 * o.wageTotal(), rising: o.wageOf(n + 1) - o.wageOf(n) > o.wageOf(n) - o.wageOf(n - 1), poor: S.funds === 0 && f1.every((v, i) => v < f0[i] || f0[i] === 0) };
  });
  ok('wages are paid for every whole day', Math.abs(wg.paid - wg.want) < 1e-6);
  ok('each further hire costs more per day than the one before', wg.rising);
  ok('an unpaid day empties the funds and costs favor', wg.poor);
// a pop-up the player opens leaves the clock running, low funds hold the speed, an unpaid day stops the clock with a pop-up
// the wage check above leaves an unpaid day waiting to open its pop-up on the next tick; it is cleared here so it does not land in the middle of this check
await page.evaluate(() => { const S = window.__game.ctx.S(); S.funds = 100000; S.brokeNew = false; S.clock.speed = 16; S.clock.resume = null; window.__game.ui.render(); });
await tool('about');
const held = await page.evaluate(() => { const c = window.__game.ctx.S().clock; return { speed: c.speed, resume: c.resume }; });
ok('a pop-up the player opens leaves the clock running', held.speed === 16 && held.resume == null);
await page.keyboard.press('Escape');
const freed = await page.evaluate(() => { const c = window.__game.ctx.S().clock; return { speed: c.speed, resume: c.resume }; });
ok('closing it keeps the speed', freed.speed === 16 && freed.resume == null);
const low = await page.evaluate(() => { const g = window.__game, o = g.ui.office, S = g.ctx.S(); S.funds = 1; const lo = o.effectiveSpeed(); S.funds = 100000; const hi = o.effectiveSpeed(); return { lo, hi, cap: g.D.get('config.clock.low_funds_speed') }; });
ok('low funds hold the speed and plenty lets it run', low.lo === low.cap && low.hi === 16);
await page.evaluate(() => { const g = window.__game, o = g.ui.office, S = g.ctx.S(); S.funds = 0; S.clock.speed = 4; S.clock.day += 1; o.advance(0); });
await page.waitForSelector('#modal .mbox h2');
const broke = await page.evaluate(() => ({ speed: window.__game.ctx.S().clock.speed, same: document.querySelector('#modal .mbox h2').textContent === window.__game.D.get('text.ui.clock.broke_title') }));
ok('an unpaid day stops the clock and opens the pop-up', broke.speed === 0 && broke.same);
await page.keyboard.press('Escape');
const noteN = await page.evaluate(() => { const g = window.__game, S = g.ctx.S(); const before = document.querySelectorAll('#toasts .toast').length; return before; });
ok('the notes of returns do not pile up', noteN <= 3);
// the automatic mode anchors a new piece once and leaves it alone after the player released it
const au = await page.evaluate(() => {
  const g = window.__game, o = g.ui.office, S = g.ctx.S();
  const id = Object.keys(g.D.get('antiques.antiques')).find((k) => k.startsWith('relic_') && !S.antiques.includes(k));
  S.antiques.push(id);
  S.locks = S.locks.filter((x) => x !== id);
  S.autoAnchored = (S.autoAnchored || []).filter((x) => x !== id);
  o.anchorFound();
  const first = S.locks.includes(id);
  S.locks = S.locks.filter((x) => x !== id);
  o.anchorFound(); o.anchorFound();
  return { first, again: S.locks.includes(id) };
});
ok('the automatic mode anchors a new piece once and leaves a released piece alone', au.first === true && au.again === false);
// the shade of the night on the map follows the clock, and the setting takes it off
await go('home');
const night1 = await page.locator('svg.map .night path').getAttribute('d');
await page.selectOption('[data-clk=speed]', '3');
await setClockPlaying(true);
await page.waitForTimeout(2200);
const night2 = await page.locator('svg.map .night path').getAttribute('d');
await setClockPlaying(false);
ok('the night shade is on the map and moves with the clock', !!night1 && night1.startsWith('M') && night1 !== night2);
await page.evaluate(() => { window.__game.ctx.settings.set('map_daynight', false); window.__game.ui.render(); });
ok('the setting takes the night shade off the map', (await page.locator('svg.map .night').count()) === 0);
// a save that names something no longer in the data is not loaded, the game starts again instead of showing an empty page
await page.evaluate(() => { const S = JSON.parse(localStorage.getItem('teleporter_save')); S.locks.push('relic_removed_event'); localStorage.setItem('teleporter_save', JSON.stringify(S)); });
await page.goto(`http://127.0.0.1:${port}/index.html?lang=zh&drafts`);
await page.waitForSelector('#panels button');
ok('a save that does not fit the data is dropped and the page still opens', (await page.locator('#panels button').count()) === 3 && !(await page.evaluate(() => window.__game.ctx.S().locks.includes('relic_removed_event'))));
// implants: worn up to the load cap, add to the attributes, and come back to the stock when the wearer is let go
const imp = await page.evaluate(() => {
  const g = window.__game, o = g.ui.office, S = g.ctx.S();
  const cap = o.loadCap();
  const id = o.hiredIds().find((k) => g.ui.office && S.staff[k].hired);
  const before = g.backend.staffStats(id, null).constitution;
  // the implants in the game, the one that adds most constitution first, so the checks follow whatever implants there are
  const I = g.D.get('items');
  const imps = Object.keys(I).filter((k) => I[k].playable && I[k].implant).sort((x, y) => (I[y].stat_add?.constitution || 0) - (I[x].stat_add?.constitution || 0));
  const first = imps[0], second = imps[1];
  for (const k of imps) S.inv[k] = (S.inv[k] || 0) + 1;
  S.staff[id].gear = [];
  const a = o.equip(id, first);
  const afterGorilla = g.backend.staffStats(id, null).constitution;
  // more implants are put on until the load cap is reached, then one more copy does not fit
  let c = true;
  for (const k of imps.slice(1)) if (o.loadOf(id) + (I[k].load || 0) <= cap) c = o.equip(id, k) && c;
  S.inv[first] += 1;
  const b = o.loadOf(id) + (I[first].load || 0) > cap ? o.equip(id, first) : false;
  const stockWhileWorn = S.inv[second];
  const load = o.loadOf(id);
  const un = o.unequip(id, second);
  const stockBack = S.inv[second];
  o.equip(id, second);
  const worn = [...o.staffGear(id)];
  const other = o.hiredIds().find((k) => k !== id);
  S.staff[id].restUntil = 0;
  const left = o.dismiss(id);
  return { cap, a, afterGorilla: afterGorilla - before, expectAdd: I[first].stat_add?.constitution || 0, b, c, stockWhileWorn, load, un, stockBack, left, gearAfter: S.staff[id].gear.length, stockAfter: worn.every((k) => S.inv[k] >= 1) };
});
ok('a piece is worn while it fits the load cap and adds to the attributes', imp.a === true && imp.afterGorilla === imp.expectAdd && imp.c === true && imp.b === false && imp.load <= imp.cap);
ok('a worn piece leaves the stock and comes back when taken off', imp.stockWhileWorn === 0 && imp.un === true && imp.stockBack === 1);
ok('letting someone go takes the implants off first, nothing is lost', imp.left === true && imp.gearAfter === 0 && imp.stockAfter);
} catch (e) {
  errors.push('script: ' + e.message);
  await page.screenshot({ path: path.join(outDir, 'fail.png'), fullPage: true });
}
await browser.close();
server.kill();
console.log(errors.length ? errors.join('\n') : 'no console errors');
