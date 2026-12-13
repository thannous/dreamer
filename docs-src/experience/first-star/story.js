// The fiction and the visitor's editable page never share a text node.
const body = document.body;
const [pause, replay, personal, again, fork, ink, story, nib, signet, note, announce] = [
  '#pause',
  '#replay',
  '#personal',
  '#again',
  '#fork',
  '#ink',
  '#storyText',
  '#nib',
  '#signet',
  '#note',
  '#announce',
].map(q);
const copy = JSON.parse(body.dataset.copy);
const opening = copy.opening;
const tales = {
  sea: { lines: [copy.seaLine, copy.seaEnd], label: copy.sea, title: copy.seaTitle },
  forest: { lines: [copy.forestLine, copy.forestEnd], label: copy.forest, title: copy.forestTitle },
};
// Italic breaks are translator-controlled. Keep the words as plain text.
function title(element, line, wrap = false) {
  const [first, accent] = line.split('|');
  const em = document.createElement('em');
  em.textContent = accent;
  element.replaceChildren(first, ' ');
  if (wrap) element.append(document.createElement('br'));
  element.append(em);
}
const [clue, encouragement] = copy.ownHint.split('|');
q('#ownHint').replaceChildren(clue, document.createElement('br'), encouragement);
const choices = [q('#sea'), q('#forest')];
const timing = { intro: 2520, decision: 6100, second: 2150, reveal: 3500, invite: 1150, out: 1970, back: 1160 };
const liftOff = timing.reveal + timing.invite;
signet.style.setProperty('--invite', timing.invite + 'ms');
const auto = () => body.dataset.mode === 'story';
const selected = () => body.dataset.path;
let elapsed = 0, previous = 0, paused = false, waiting = 0, run = 0;
let animations = [];
function cancel() {
  clearTimeout(waiting);
  cancelAnimationFrame(tick);
  previous = 0;
  run++;
}
let suspended = false;
function blocked() {
  return paused || suspended || document.hidden;
}
function schedule(delay = 0) {
  if (blocked()) return;
  const id = run;
  const start = () => {
    if (run === id) {
      tick = requestAnimationFrame((now) => {
        if (id === run) advance(now);
      });
    }
  };
  if (delay > 25) waiting = setTimeout(start, delay);
  else start();
}
function hold(value) {
  const changed = paused !== value;
  paused = value;
  pause.setAttribute('aria-pressed', String(value));
  pause.setAttribute('aria-label', value ? copy.resume : copy.pause);
  pause.title = value ? copy.resume : copy.pause;
  if (changed) syncClock();
}
function syncClock() {
  if (blocked() && previous) elapsed += Math.max(0, performance.now() - previous);
  cancel();
  if (blocked()) {
    for (const a of document.getAnimations()) {
      if (a.playState === 'running') {
        a.pause();
        animations.push(a);
      }
    }
    return;
  }
  for (const a of animations) if (a.playState === 'paused') a.play();
  animations = [];
  if (current() === 'story' || flight) schedule();
}
function restoreScene() {
  signet.style.removeProperty('scale');
  for (const el of [sky, night, left, sheet, heaven, star, q('.caption')]) el.removeAttribute('style');
  ctx.clearRect(0, 0, w, h);
}
function describe() {
  const tale = tales[selected()];
  q('#skyTag').textContent = tale ? copy.firstStar : copy.skyTag;
  title(q('#sky-title'), tale?.title || copy.myStar);
  q('.caption p').textContent = auto() ? copy.touchStory : copy.touchOwn;
}
function scene(state) {
  const live = state === 'story', own = state === 'write', heavenly = state === 'sky';
  body.dataset.scene = state;
  signet.disabled = state !== 'read';
  pause.hidden = !live;
  replay.hidden = live;
  personal.hidden = own || (!auto() && heavenly);
  q('.imprint').hidden = !auto();
  q('.actions').hidden = auto();
  draft.hidden = auto();
  ink.hidden = !auto();
  fork.hidden = !live;
  // Keep the return layout in place under the sky so the light lands on the last letter.
  q('#ownHint').hidden = auto();
  again.hidden = !(auto() && (state === 'read' || heavenly));
  writing.inert = heavenly;
  heaven.inert = !heavenly;
  if (!heavenly || auto()) {
    q('#eyebrow').textContent = live ? copy.tonight : own ? copy.wake : copy.memory;
    title(q('#heading'), live ? copy.heading : own ? copy.ownTitle : tales[selected()].title, live || own);
  }
  note.textContent = live ? copy.hint : !auto() ? copy.privacy : heavenly ? copy.closing : '';
  if (heavenly || state === 'read') {
    announce.textContent = heavenly
      ? q('#sky-title').textContent + '. ' + q('.caption p').textContent
      : story.textContent;
  }
  paintSky(heavenly ? 1 : 0, heavenly ? 1 : 0, center(star));
}
function tail() {
  const text = story.firstChild;
  if (!text) return center(ink);
  const range = document.createRange();
  range.setStart(text, Math.max(0, text.length - 1));
  range.setEnd(text, text.length);
  const rect = range.getBoundingClientRect();
  return { x: rect.right, y: rect.top + rect.height * .62 };
}
function moveNib() {
  if (nib.hasAttribute('hidden')) return;
  const p = tail(), box = sheet.getBoundingClientRect();
  nib.style.setProperty('--angle', (-3 + 6 * Math.sin(story.textContent.length * .89)) + 'deg');
  nib.style.left = (p.x - box.left + 3) + 'px';
  nib.style.top = (p.y - box.top) + 'px';
}
function reveal(text, done = false) {
  if (story.textContent !== text) {
    story.textContent = text;
    ink.scrollTop = ink.scrollHeight;
  }
  nib.toggleAttribute('hidden', done || reduced.matches);
  if (!done) moveNib();
}
function progressText(line, clock, duration) {
  if (reduced.matches) return line;
  const count = Math.floor(line.length * clamp(clock / duration));
  return line.slice(0, Math.max(1, count));
}
function choose(path, byHand) {
  if (current() !== 'story') return;
  if (byHand && selected() === path) {
    if (paused) hold(false);
    return;
  }
  if (byHand) {
    if (paused) hold(false);
    cancel();
  }
  const unfinished = selected() === 'door' && !reduced.matches ? 1 - clamp(elapsed / timing.intro) : 0;
  elapsed = -unfinished * 860;
  signet.disabled = true;
  body.dataset.path = path;
  for (const option of choices) option.setAttribute('aria-pressed', String(option.id === path));
  const tale = tales[path];
  note.textContent = path === 'sea' ? copy.seaNote : copy.forestNote;
  announce.textContent = tale.label + '. ' + opening + ' ' + tale.lines.join(' ');
  if (!elapsed) reveal(opening);
  if (byHand) schedule();
}
function openScene(mode) {
  cancel();
  for (const a of animations) a.cancel();
  animations = [];
  flight = null;
  elapsed = 0;
  paused = false;
  hold(false);
  restoreScene();
  body.dataset.mode = mode;
  body.dataset.path = 'door';
  for (const option of choices) option.setAttribute('aria-pressed', 'false');
  announce.textContent = '';
  if (auto()) {
    scene('story');
    announce.textContent = opening + ' ' + copy.invitation;
    reveal(progressText(opening, 50, timing.intro));
    schedule();
  } else {
    scene('write');
    sync();
    // A freshly loaded, sandboxed sheet may not focus a field until a
    // gesture reaches the frame itself. The launcher focuses the frame.
    if (!navigator.userActivation || navigator.userActivation.isActive) draft.focus({ preventScroll: true });
  }
}
function settle(up, focus) {
  cancel();
  flight = null;
  restoreScene();
  const dest = up ? 'sky' : auto() ? 'read' : 'write';
  scene(dest);
  if (focus) (up ? star : auto() ? again : send).focus({ preventScroll: true });
}
function move(up, automatic = false) {
  if (flight || (!auto() && send.disabled)) return;
  const focus = !automatic || writing.contains(document.activeElement) || document.activeElement === pause;
  cancel();
  signet.disabled = true;
  if (up) describe();
  if (reduced.matches) return settle(up, focus);
  if (!auto() && up) draft.scrollTop = draft.scrollHeight;
  const f = {
    up,
    focus,
    ink: auto() ? tail() : endOfInk(),
    stamp: center(auto() ? signet : seal),
    anchor: center(star),
    duration: up ? timing.out : timing.back,
  };
  flight = f;
  writing.inert = heaven.inert = true;
  body.dataset.scene = 'transition';
  pause.hidden = !automatic;
  replay.hidden = automatic;
  elapsed = 0;
  drawFlight(up ? 0 : 1, f);
  schedule();
}
function advance(now) {
  if (blocked()) return;
  if (previous) elapsed += Math.max(0, now - previous);
  previous = now;
  if (flight) {
    const u = clamp(elapsed / flight.duration);
    if (u === 1 || reduced.matches) return settle(flight.up, flight.focus);
    drawFlight(flight.up ? u : 1 - u, flight);
    return schedule();
  }
  if (current() !== 'story') return;
  if (selected() === 'door') {
    if (elapsed < timing.decision) {
      reveal(progressText(opening, elapsed, timing.intro), elapsed >= timing.intro);
      return schedule(elapsed < timing.intro && !reduced.matches ? 42 : timing.decision - elapsed);
    }
    choose('sea', false);
  }
  if (elapsed < 0) {
    reveal(progressText(opening, elapsed + 860, 860));
    return schedule(37);
  }
  const [a, b] = tales[selected()].lines;
  if (elapsed < timing.second) {
    reveal(opening + ' ' + progressText(a, elapsed, timing.second));
    return schedule(reduced.matches ? timing.second - elapsed : 44);
  }
  const rest = opening + ' ' + a + ' ';
  if (!reduced.matches && elapsed < timing.reveal) {
    reveal(rest + progressText(b, elapsed - timing.second, timing.reveal - timing.second));
    return schedule(42);
  }
  reveal(rest + b, true);
  if (elapsed < liftOff) {
    // A reduced-motion reader sees the full final sentence from its first beat.
    signet.disabled = false;
    return schedule(liftOff - elapsed);
  }
  move(true, true);
}
function refresh() {
  prepare();
  if (reduced.matches) nib.setAttribute('hidden', '');
  if (flight) {
    if (reduced.matches) return settle(flight.up, flight.focus);
    // Re-measure in page coordinates before reapplying perspective.
    restoreScene();
    flight.ink = auto() ? tail() : endOfInk();
    flight.stamp = center(auto() ? signet : seal);
    flight.anchor = center(star);
    const t = clamp(elapsed / flight.duration);
    drawFlight(flight.up ? t : 1 - t, flight);
  } else {
    const up = current() === 'sky';
    paintSky(up ? 1 : 0, up ? 1 : 0, center(star));
    if (current() === 'story') moveNib();
  }
}
for (const option of choices) option.addEventListener('click', () => choose(option.id, true));
pause.addEventListener('click', () => hold(!paused));
personal.addEventListener('click', () => openScene('personal'));
replay.addEventListener('click', () => {
  openScene('story');
  pause.focus({ preventScroll: true });
});
signet.addEventListener('click', () => {
  if (signet.disabled || flight) return;
  if (paused) hold(false);
  move(true);
});
send.addEventListener('click', () => move(true));
again.addEventListener('click', () => move(true));
star.addEventListener('click', () => move(false));
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  if (current() === 'sky') move(false);
  else parent.postMessage('noctalia:close-writer', '*');
});
// The frame has an opaque origin. Only the embedding page can start or stop it.
// The editable text never crosses this boundary.
window.addEventListener('message', (event) => {
  if (event.source !== parent) return;
  if (event.data === 'noctalia:suspend') {
    suspended = true;
    syncClock();
  } else if (event.data === 'noctalia:story' || event.data === 'noctalia:personal') {
    suspended = false;
    openScene(event.data.slice('noctalia:'.length));
  }
});
document.addEventListener('visibilitychange', syncClock);
window.addEventListener('resize', refresh);
reduced.addEventListener('change', refresh);
prepare();
openScene(body.dataset.modeStart);
document.fonts.ready.then(refresh);
