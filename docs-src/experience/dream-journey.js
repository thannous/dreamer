import { createDreamGallery } from './dream-gallery.js';

/** One pinned scene: illustrated dreams, meaning, then their shared symbols. */
export function initDreamJourney(heroReady, seek = top => window.scrollTo({ top, behavior: 'instant' })) {
  if (!('IntersectionObserver' in window) || !('ResizeObserver' in window)) return null;
  const section = document.querySelector('.oh-dreams');
  const track = section?.querySelector('.oh-dreamspace');
  const pin = track?.querySelector('.oh-dreamspace-pin');
  const cards = pin?.querySelector('.oh-dreamspace-stage');
  const head = section?.querySelector('.oh-section-head');
  const closing = pin?.querySelector('.oh-dreams-closing');
  const understanding = document.querySelector('.oh-understand');
  const map = understanding?.querySelector('.oh-starmap');
  if (!cards || !head || !map || !closing) return null;
  // Three equal beats. The next section enters as soon as the symbols land.
  // Native vertical scrolling always owns the playhead.
  const beat = 0.75;
  const flightEnd = 0.85;
  const copy = [head.querySelector('h2').textContent, closing.textContent,
    understanding.querySelector('h2').textContent];
  track.style.height = `${100 * (1 + copy.length * beat)}svh`;
  const progressLabels = {
    en: 'Scroll to explore', fr: 'Faites défiler pour explorer', de: 'Scrollen zum Entdecken',
    es: 'Desliza para explorar', it: 'Scorri per esplorare', pt: 'Role para explorar',
  };
  const progress = document.createElement('div');
  progress.className = 'oh-journey-progress';
  progress.setAttribute('role', 'group');
  progress.setAttribute('aria-label', progressLabels[document.documentElement.lang.slice(0, 2)] || progressLabels.en);
  progress.innerHTML = '<span class="oh-journey-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span class="oh-journey-progress-fill"></span></span>';
  const meter = progress.querySelector('[role=progressbar]');
  meter.setAttribute('aria-label', progress.getAttribute('aria-label'));
  const fill = progress.querySelector('.oh-journey-progress-fill');
  const dots = copy.map((_, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'oh-journey-progress-dot';
    dot.style.top = `${i * 100 / 3}%`;
    dot.setAttribute('aria-label', copy[i]);
    dot.addEventListener('click', () => {
      // Land inside the final hold. Rounding the very last flight pixel can
      // otherwise cancel a replay when the browser scrolls a control into view.
      const position = i === 2 ? i + (1 + flightEnd) / 2 : i + 0.25;
      seek(window.scrollY + track.getBoundingClientRect().top + position * beat * pin.clientHeight);
    });
    progress.append(dot);
    return dot;
  });
  const title = document.createElement('h2');
  title.className = 'oh-h2 oh-journey-title';
  const labels = document.createElement('span');
  labels.className = 'oh-journey-labels';
  title.append(labels);
  const phrases = copy.map((text) => {
    const phrase = document.createElement('span');
    phrase.className = 'oh-journey-phrase';
    phrase.setAttribute('aria-hidden', 'true');
    phrase.textContent = text;
    labels.append(phrase);
    return phrase;
  });
  // Fit each translation to the space beside the star. Transforms don't
  // change layout, so the observer only runs on resize or font changes.
  const fit = new ResizeObserver(() => {
    const available = labels.clientWidth;
    for (const phrase of phrases) {
      const width = phrase.offsetWidth;
      if (width) phrase.style.setProperty('--intro-scale', Math.min(2.6, available / width));
    }
  });
  fit.observe(labels);
  phrases.forEach(phrase => fit.observe(phrase));
  const marker = document.createComment('constellation position for static fallback');
  map.before(marker);
  pin.append(progress);
  const gallery = createDreamGallery(cards, map, title);
  head.classList.add('oh-journey-source');
  closing.classList.add('oh-journey-source');
  understanding.classList.add('oh-journey-source');
  document.documentElement.classList.add('exp-journey');
  let ready = false, active = -1, frame = 0, seen = false, titleVisible = false;
  const state = { gallery, mapProgress: 0, mapActive: false };
  const clamp = (x) => Math.max(0, Math.min(1, x));
  let lastIndex = -1, lastPercent = -1;
  const update = () => {
    frame = 0;
    const position = -track.getBoundingClientRect().top / (beat * pin.clientHeight);
    const index = position < 1 ? 0 : position < 2 ? 1 : 2;
    const p = clamp(position / copy.length);
    fill.style.transform = `scaleY(${p})`;
    const percent = Math.round(p * 100);
    if (percent !== lastPercent) { lastPercent = percent; meter.setAttribute('aria-valuenow', String(percent)); }
    if (index !== lastIndex) {
      lastIndex = index;
      if (index !== 2 && map.contains(document.activeElement)) dots[index].focus({ preventScroll: true });
      map.inert = index !== 2;
      pin.classList.toggle('is-map', index === 2);
      meter.setAttribute('aria-valuetext', `${index + 1}/3, ${copy[index]}`);
      dots.forEach((dot, i) => {
        dot.classList.toggle('is-current', i === index);
        dot.classList.toggle('is-past', i < index);
        if (i === index) dot.setAttribute('aria-current', 'step');
        else dot.removeAttribute('aria-current');
      });
    }
    gallery.update(index, p);
    const mapProgress = clamp((position - 2) / flightEnd);
    if (state.mapActive !== (index === 2) || mapProgress !== state.mapProgress) {
      state.mapActive = index === 2;
      state.mapProgress = mapProgress;
      state.paintMap?.();
    }
    const enabled = ready && !document.documentElement.classList.contains('exp-intro-pending');
    const showProgress = enabled && seen;
    if (progress.hidden !== !showProgress) progress.hidden = !showProgress;
    // On tall screens the first heading comes into view well before the
    // pinned scene. Reset it off screen even if the step never changed.
    const current = enabled && titleVisible ? index : -1;
    if (current === active) return;
    active = current;
    phrases.forEach((phrase, i) => {
      phrase.classList.toggle('is-current', i === current);
      phrase.setAttribute('aria-hidden', String(i !== current));
    });
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === title) titleVisible = entry.isIntersecting;
      else seen = entry.isIntersecting && entry.intersectionRatio >= 0.5;
    }
    schedule();
  }, { threshold: [0, 0.5] });
  observer.observe(pin);
  observer.observe(title);
  const gates = new MutationObserver(schedule);
  gates.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  heroReady.then(() => { ready = true; schedule(); });
  update();
  return Object.assign(state, {
    restore() {
      state.mapCleanup?.();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect(); gates.disconnect(); fit.disconnect();
      pin.classList.remove('is-map');
      track.style.height = '';
      marker.replaceWith(map); title.remove(); progress.remove(); gallery.destroy();
      [head, closing, understanding].forEach(el => el.classList.remove('oh-journey-source'));
      map.inert = false;
      document.documentElement.classList.remove('exp-journey');
    },
  });
}
