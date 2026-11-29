// The game guide: short tips at the moments that matter, each with the control it is about outlined on the page.
// The tips, their order, the controls they point at and their thresholds are in config.guide; this file only knows how to tell when a moment has come.
// A tip shows while its moment lasts and is put away for good when the player dismisses it or uses the control it points at. A tip marked repeat,
// such as short funds, comes back the next time its moment comes. Which tips are put away is kept in the save, whether tips show at all in the settings.
export function createGuide(X) {
  const { D, ctx, U, esc, st, office } = X;
  const G = D.get('config.guide');
  const P = G.params;
  const O = D.get('config.office');
  const el = document.createElement('div');
  el.id = 'guide';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.appendChild(el);
  let current = null;
  let marked = null;
  // whether the outlined control is the first target of its step, the control that does the thing; the later ones only lead to it, such as a panel button
  let final = false;

  const S = () => ctx.S();
  const seen = () => (S().guide ||= { seen: [] }).seen;
  const modal = () => st.modal?.kind || null;
  const paid = () => office.hiredIds().filter((id) => !D.get('staff.staff')[id]?.dev_only);
  const ready = () => S().dispatches.some((d) => !d.claimed && d.readyDay <= S().clock.day);
  // the moments, by the name config.guide.steps gives them
  const WHEN = {
    first_place: () => S().seq === 0 && !modal(),
    first_dispatch: () => S().seq === 0 && modal() === 'dispatch',
    first_away: () => S().seq === 1 && S().dispatches.some((d) => !d.claimed && d.readyDay > S().clock.day) && !modal(),
    report_ready: () => ready() && !modal(),
    antique_found: () => S().antiques.some((id) => { const an = D.get('antiques.antiques')[id]; return an && (an.era || an.event) && !S().locks.includes(id) && !(S().autoAnchored || []).includes(id); }),
    items_useful: () => S().seq >= P.items_after_trips,
    can_hire: () => S().seq >= P.hire_after_trips && S().funds >= O.hire_cost * P.hire_funds_mult,
    no_secretary: () => paid().length >= P.secretary_staff && !S().secretary,
    low_funds: () => office.lowFunds(),
    auto_mode: () => S().seq >= P.auto_after_trips && !S().clock.auto,
    home_ready: () => S().energy >= O.home_cost,
  };
  for (const step of G.steps) if (!WHEN[step.when]) throw new Error('未知的指引时机 ' + step.when);

  // a control behind an open pop-up cannot be pointed at, so with a pop-up open only controls inside it count
  function targetOf(step) {
    for (const [i, sel] of step.target.entries()) {
      if (modal() && !sel.startsWith('#modal')) continue;
      const found = document.querySelector(sel);
      if (found && found.getClientRects().length) return { found, final: i === 0 };
    }
    return null;
  }

  function update() {
    const s = S();
    if (!s.guide) s.guide = { seen: [] };
    // a repeating tip is free to come back once its moment has passed
    for (const step of G.steps) if (step.repeat && seen().includes(step.id) && !WHEN[step.when]()) s.guide.seen = seen().filter((x) => x !== step.id);
    let pick = null, target = null;
    if (ctx.settings.get('guide') && modal() !== 'welcome' && s.welcomed !== false) {
      for (const step of G.steps) {
        if (seen().includes(step.id) || !WHEN[step.when]()) continue;
        const t = targetOf(step);
        if (t) { pick = step; target = t.found; final = t.final; break; }
      }
    }
    if (marked && marked !== target) marked.classList.remove('guide-hl');
    marked = target;
    if (target) target.classList.add('guide-hl');
    if ((pick?.id || null) === current) { place(); return; }
    current = pick?.id || null;
    el.hidden = !pick;
    el.innerHTML = pick ? `<div class="guide-title">${esc(U.guide.title)}</div><p>${esc(U.guide.tips[pick.id].replace('{n}', String(D.get('config.clock.low_funds_days'))))}</p>
      <div class="row"><button class="primary" data-guide="ok">${esc(U.guide.ok)}</button><button class="ghost" data-guide="off">${esc(U.guide.off)}</button></div>` : '';
    place();
  }

  // The tip is set beside the control it points at, so it does not cover the page at random: below the control when it fits, above it otherwise,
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

  function putAway(id) {
    if (!id || seen().includes(id)) return;
    seen().push(id);
    ctx.save();
  }
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-guide]');
    if (!b) return;
    if (b.dataset.guide === 'off') ctx.settings.set('guide', false); else putAway(current);
    current = null;
    update();
  });
  // using the control a tip points at is as good as reading it
  // a control that only leads on, such as the button that opens a panel, keeps the tip, which then points inside the panel
  document.addEventListener('click', (ev) => { if (marked && current && final && marked.contains(ev.target)) putAway(current); }, true);

  function reset() {
    S().guide = { seen: [] };
    ctx.save();
    current = null;
    update();
  }
  return { update, reset, current: () => current };
}
