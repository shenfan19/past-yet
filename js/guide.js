// The game guide. Two kinds of tips, each pointing at one control on the page with an outline, set beside it, and naming the thing in front of the player:
// the tour, which walks a first trip from the city on the map to the report and then into the automatic mode, and the moments, short funds, a new antique,
// a place just opened, enough energy to go home, room to hire and a roster without a secretary, each told with its own numbers.
// The tour is read from the state of the game, not from a stored step: a step is the first one whose work is not yet done, so leaving a pop-up takes the
// tour back to the step that opens it. It counts from where it began, so it can be shown again in a game already under way.
// config.guide gives the order of the tips and their thresholds; the texts are ui.guide.tips in each language.
import { staffName, staffTraits } from './narrate.js';

export function createGuide(X) {
  const { D, ctx, T, U, esc, st, office } = X;
  const G = D.get('config.guide');
  const P = G.params;
  const O = D.get('config.office');
  const SEP = U.fmt.sep;
  const el = document.createElement('div');
  el.id = 'guide';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.appendChild(el);
  let shown = null;
  let lastHtml = '';
  let marked = null;
  // whether using the outlined control finishes the tip; a control that only leads on, such as the button that opens a panel, does not
  let final = false;

  const S = () => ctx.S();
  const claimedCount = () => (S().trips || []).length;
  function state() {
    const s = S();
    if (!s.guide) s.guide = { seen: [] };
    if (!s.guide.tour) s.guide.tour = { base: s.seq, claimed: claimedCount() };
    s.guide.fresh ||= [];
    return s.guide;
  }
  const seen = (id) => state().seen.includes(id);
  const modal = () => st.modal?.kind || null;
  const fill = (key, vars = {}) => Object.entries(vars).reduce((t, [k, v]) => t.split('{' + k + '}').join(String(v)), U.guide.tips[key]);
  const q = (sel) => { const e = document.querySelector(sel); return e && e.getClientRects().length ? e : null; };
  const pinEl = (pin) => (pin ? q(`svg.map g.pt[data-id="${CSS.escape(pin.id)}"]`) : null);
  const days = (n) => String(Math.round(n * 10) / 10);
  const paidCount = () => office.hiredIds().filter((id) => !D.get('staff.staff')[id]?.dev_only).length;

  // ---------- what the tour points at ----------
  // the place an antique points to, by the name the antiques list gives it, so a tip tells no more than the list does
  const placeName = (id) => (T.eras[id] ? T.eras[id].short : T.catalog[id].place);
  // the place the tour suggests: an open one nobody is at, one never visited first
  function suggested() {
    const s = S();
    const open = [...D.get('config.eras').filter((id) => X.eraOpen(id)), ...D.get('catalog.active_events').filter((e) => !e.era && X.anchored('relic_' + e.id)).map((e) => e.id)]
      .filter((id) => !office.eraBusy(id) && X.worldMap.pinOf(id));
    return open.find((id) => s.stars[id] === undefined) || open[0] || null;
  }
  const tripSent = () => S().seq > state().tour.base;
  const firstClaimed = () => claimedCount() > state().tour.claimed;
  const ready = () => S().dispatches.filter((d) => !d.claimed && d.readyDay <= S().clock.day);
  const away = () => S().dispatches.filter((d) => !d.claimed && d.readyDay > S().clock.day);
  const deskEvent = () => st.map.cat || st.form?.eraId;
  function kitFor(id) {
    const inv = S().inv;
    const items = st.map.cat ? Object.keys(D.get('items')).filter((k) => ctx.backend.lightKitAllowed(id, k)) : Object.keys(ctx.era(id).itemBindings);
    return items.filter((k) => (inv[k] || 0) > 0).map((k) => T.items[k].name);
  }
  const pressureNames = (id) => (st.map.cat ? Object.entries(ctx.backend.pressureOf(id).base).map(([c, lv]) => U.dispatch.channel_names[c] + ' ' + U.dispatch.channel_levels[lv]) : []);

  // antiques that can go to the institute, the dearest first: a copy that is not the anchored one
  function sellable() {
    const s = S();
    const counts = new Map();
    for (const id of s.antiques) counts.set(id, (counts.get(id) || 0) + 1);
    return [...counts].filter(([id, n]) => { const an = D.get('antiques.antiques')[id]; return an && (an.era || an.event) && n - (s.locks.includes(id) ? 1 : 0) > 0; })
      .map(([id]) => ({ id, grant: office.grantQuote(id).total })).sort((a, b) => b.grant - a.grant);
  }
  const placeOfAntique = (id) => { const an = D.get('antiques.antiques')[id]; return an.era || an.event; };
  // an anchored antique can be released while nobody is away at its place and another place stays open, the rule of the antiques panel
  function releasable(id) {
    const s = S(), an = D.get('antiques.antiques')[id];
    if (!an.era) return true;
    return !s.dispatches.some((d) => !d.claimed && d.eraId === an.era) && s.locks.some((x) => x !== id && D.get('antiques.antiques')[x]?.era);
  }
  // the antique to raise funds with: the dearest that can go, a spare copy as it is or an anchored one once it is released
  function toSell() {
    const s = S();
    const loose = sellable().map((x) => ({ ...x, anchored: false }));
    const held = [...new Set(s.antiques)].filter((id) => { const an = D.get('antiques.antiques')[id]; return an && (an.era || an.event) && s.locks.includes(id) && !loose.some((x) => x.id === id) && releasable(id); })
      .map((id) => ({ id, grant: office.grantQuote(id).total, anchored: true }));
    return [...loose, ...held].sort((a, b) => b.grant - a.grant)[0] || null;
  }
  const sortedByGrant = () => st.sort.ants?.k === 'sell' && st.sort.ants.dir < 0;
  // who the guide suggests as secretary: someone at the agency now, the founder last
  const secretaryPick = () => office.hiredIds().filter((id) => !D.get('staff.staff')[id]?.dev_only && office.staffState(id) === 'ready').sort((a, b) => (a === S().founder?.id) - (b === S().founder?.id))[0] || null;
  // a new antique the player has not anchored or let go
  const found = () => S().antiques.find((id) => { const an = D.get('antiques.antiques')[id]; return an && (an.era || an.event) && !S().locks.includes(id) && !(S().autoAnchored || []).includes(id) && !seen('anchor:' + id); }) || null;
  // a place the player opened with the guide and has not been to yet
  const justOpened = () => state().fresh.find((id) => S().stars[id] === undefined && !S().dispatches.some((d) => d.eraId === id) && !seen('open:' + id) && X.worldMap.pinOf(id)) || null;

  // Each tip: on() when it applies now, at() the control and whether using it finishes the tip, text() its words, key() when it is put away per thing.
  const TIPS = {
    pin: {
      on: () => !tripSent() && !modal() && suggested(),
      at: () => ({ el: pinEl(X.worldMap.pinOf(suggested())) || q('svg.map'), final: false }),
      text: () => fill('pin'),
    },
    event: {
      on: () => !tripSent() && modal() === 'place',
      at: () => ({ el: q(`#modal .evrow[data-id="${CSS.escape(suggested() || '')}"]`) || q('#modal .evrow'), final: false }),
      text: () => fill('event'),
    },
    staff: {
      on: () => !tripSent() && modal() === 'dispatch' && !seen('staff'),
      at: () => ({ el: q('#home-desk > div:first-child'), final: true }),
      text: () => fill('staff', { name: staffName(D, st.form.staffId) }),
    },
    kit: {
      on: () => !tripSent() && modal() === 'dispatch' && seen('staff') && !seen('kit'),
      at: () => ({ el: q('#home-desk > div:nth-child(2)'), final: true }),
      text: () => {
        const id = deskEvent(), kit = kitFor(id), press = pressureNames(id);
        if (kit.length) return fill('kit_have', { items: kit.join(SEP) });
        return fill(press.length ? 'kit_none' : 'kit_free', { pressure: press.join(SEP) });
      },
    },
    send: {
      on: () => !tripSent() && modal() === 'dispatch' && seen('kit'),
      at: () => ({ el: q('#modal [data-act=send]'), final: true }),
      text: () => fill('send'),
      scroll: true,
    },
    play: {
      on: () => tripSent() && !modal() && S().clock.speed === 0 && !firstClaimed() && !ready().length,
      at: () => ({ el: q('[data-clk=play]'), final: true }),
      text: () => fill('play'),
    },
    speed: {
      on: () => tripSent() && !modal() && S().clock.speed > 0 && office.selectedSpeed() < P.fast_speed && !firstClaimed() && away().length && !seen('speed'),
      at: () => ({ el: q('[data-clk=speed]'), final: true }),
      text: () => fill('speed', { n: days(Math.min(...away().map((d) => d.readyDay - S().clock.day))), x: P.fast_speed }),
    },
    claim: {
      on: () => tripSent() && !firstClaimed() && ready().length && !modal(),
      at: () => ({ el: q('[data-act=claim]'), final: true }),
      text: () => fill('claim', { name: staffName(D, ready()[0].spec.staffId) }),
    },
    auto: {
      on: () => firstClaimed() && !modal() && !S().clock.auto,
      at: () => ({ el: q('[data-clk=auto]'), final: true }),
      text: () => fill('auto'),
    },
    faster: {
      on: () => firstClaimed() && !modal() && S().clock.auto && office.selectedSpeed() < P.auto_speed && !seen('faster'),
      at: () => ({ el: q('[data-clk=speed]'), final: true }),
      text: () => fill('faster', { x: P.auto_speed }),
    },

    // ---------- the moments ----------
    low_funds: {
      on: () => office.lowFunds(),
      // in the antiques panel the tip walks the sale: the spares in one go, or sort by the grant, release the dearest if it is anchored, transfer it
      stage: () => {
        if (office.spareOffers().length) return 'spares';
        const pick = toSell();
        if (!pick) return 'fire';
        if (modal() !== 'antiques') return pick.anchored ? 'locked' : 'one';
        if (!sortedByGrant()) return 'sort';
        return S().locks.includes(pick.id) ? 'unlock' : 'sell';
      },
      at: () => {
        const stage = TIPS.low_funds.stage(), pick = toSell();
        const id = pick ? CSS.escape(pick.id) : '';
        if (modal() === 'antiques') {
          if (stage === 'spares') return { el: q('#modal [data-act=sellspares]'), final: true };
          if (stage === 'sort') return { el: q('#modal [data-act=lsort][data-id="ants:sell"]'), final: false };
          if (stage === 'unlock') return { el: q(`#modal [data-act=antlock][data-id="${id}"]`), final: false };
          if (stage === 'sell') return { el: q(`#modal [data-act=antsell][data-id="${id}"]`), final: true };
          return { el: null };
        }
        if (modal() === 'roster') return { el: stage === 'fire' ? q('#modal [data-act=fire]:not([disabled])') : null, final: true };
        if (modal()) return { el: null };
        return { el: stage === 'fire' ? q('#panel-roster') : q('#panel-antiques'), final: false };
      },
      text: () => {
        const stage = TIPS.low_funds.stage(), pick = toSell();
        const left = days(S().funds / Math.max(office.wageTotal(), 1));
        const vars = { d: left, sum: Math.round(office.spareOffers().reduce((a, o) => a + o.n * o.price, 0)), save: Math.round(office.wageOf(paidCount()) - office.wageOf(paidCount() - 1)) };
        if (pick) Object.assign(vars, { name: T.antiques[pick.id].name, grant: Math.round(pick.grant), place: placeName(placeOfAntique(pick.id)) });
        return fill('low_' + stage, vars);
      },
      repeat: true,
    },
    anchor: {
      on: () => !!found(),
      at: () => (modal() === 'antiques' ? { el: q(`#modal [data-act=antlock][data-id="${CSS.escape(found())}"]`), final: true } : { el: !modal() && q('#panel-antiques'), final: false }),
      text: () => fill('anchor', { name: T.antiques[found()].name, place: placeName(placeOfAntique(found())) }),
      key: () => 'anchor:' + found(),
    },
    opened: {
      on: () => !modal() && !!justOpened(),
      at: () => ({ el: pinEl(X.worldMap.pinOf(justOpened())), final: true }),
      text: () => fill('opened', { place: placeName(justOpened()) }),
      key: () => 'open:' + justOpened(),
    },
    home: {
      on: () => S().energy >= O.home_cost && !modal(),
      at: () => ({ el: q('#home-complete'), final: true }),
      text: () => fill('home', { e: Math.floor(S().energy), goal: O.home_cost }),
    },
    hire: {
      on: () => firstClaimed() && S().funds >= O.hire_cost * P.hire_funds_mult && !office.lowFunds(),
      at: () => (modal() === 'roster' ? { el: q('#modal #lb-hire [data-act=hire]'), final: true } : { el: !modal() && q('#panel-roster'), final: false }),
      text: () => fill('hire', { funds: Math.floor(S().funds), cost: O.hire_cost, wage: Math.round(office.wageOf(paidCount() + 1) - office.wageOf(paidCount())) }),
    },
    secretary: {
      on: () => paidCount() >= P.secretary_staff && !S().secretary,
      at: () => (modal() === 'roster' ? { el: secretaryPick() && q(`#modal [data-act=appoint][data-id="${CSS.escape(secretaryPick())}"]`), final: true } : { el: !modal() && q('#panel-roster'), final: false }),
      text: () => (modal() === 'roster' && secretaryPick()
        ? fill('secretary_in', { name: staffName(D, secretaryPick()), perk: staffTraits(D, secretaryPick()).map((t) => X.traitPerk(t)).join(SEP) })
        : fill('secretary', { n: paidCount() })),
    },
  };
  for (const id of G.order) if (!TIPS[id]) throw new Error('未知的指引提示 ' + id);
  const keyOf = (id) => (TIPS[id].key ? TIPS[id].key() : id);

  function update() {
    const g = state();
    for (const id of G.order) if (TIPS[id].repeat && seen(id) && !TIPS[id].on()) g.seen = g.seen.filter((x) => x !== id);
    let pick = null, target = null;
    if (ctx.settings.get('guide') && modal() !== 'welcome' && S().welcomed !== false) {
      for (const id of G.order) {
        if (seen(keyOf(id)) || !TIPS[id].on()) continue;
        const t = TIPS[id].at();
        if (t.el) { pick = id; target = t.el; final = t.final; break; }
      }
    }
    if (marked && marked !== target) marked.classList.remove('guide-hl');
    marked = target;
    if (target) target.classList.add('guide-hl');
    const key = pick ? keyOf(pick) : null;
    if (key !== shown && pick && TIPS[pick].scroll) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    shown = key;
    const html = pick ? `<div class="guide-title">${esc(U.guide.title)}</div><p>${esc(TIPS[pick].text())}</p>
      <div class="row"><button class="primary" data-guide="ok">${esc(U.guide.ok)}</button><button class="ghost" data-guide="off">${esc(U.guide.off)}</button></div>` : '';
    el.hidden = !pick;
    if (html !== lastHtml) { el.innerHTML = html; lastHtml = html; }
    place();
  }

  function putAway(key) {
    if (!key || seen(key)) return;
    state().seen.push(key);
    ctx.save();
  }
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-guide]');
    if (!b) return;
    if (b.dataset.guide === 'off') ctx.settings.set('guide', false); else putAway(shown);
    update();
  });
  document.addEventListener('click', (ev) => {
    // anchoring the antique the guide pointed at marks its place, so the next tip can show it on the map
    const lock = ev.target.closest('[data-act=antlock][data-free]');
    if (lock && marked && marked.contains(lock)) { const p = placeOfAntique(lock.dataset.id); if (!state().fresh.includes(p)) state().fresh.push(p); }
    if (marked && shown && final && marked.contains(ev.target)) putAway(shown);
  }, true);

  // The tip is set beside the control it points at, below it when it fits and above it otherwise,
  // and at the bottom left, where the stylesheet puts it, when the control is off the screen.
  function place() {
    el.style.top = el.style.left = el.style.bottom = '';
    if (el.hidden || !marked) return;
    const r = marked.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight) return;
    const w = el.offsetWidth, h = el.offsetHeight, gap = G.gap_px;
    const top = r.bottom + gap + h <= innerHeight ? r.bottom + gap : r.top - gap - h >= 0 ? r.top - gap - h : null;
    if (top === null) return;
    el.style.top = top + 'px';
    el.style.bottom = 'auto';
    el.style.left = Math.max(gap, Math.min(r.left, innerWidth - w - gap)) + 'px';
  }
  let placing = false;
  const replace = () => { if (placing) return; placing = true; requestAnimationFrame(() => { placing = false; place(); }); };
  addEventListener('scroll', replace, { capture: true, passive: true });
  addEventListener('resize', replace);

  // showing every tip again starts the tour from where the game stands
  function reset() {
    S().guide = { seen: [], tour: { base: S().seq, claimed: claimedCount() }, fresh: [] };
    ctx.save();
    shown = null;
    update();
  }
  return { update, reset, current: () => shown };
}
