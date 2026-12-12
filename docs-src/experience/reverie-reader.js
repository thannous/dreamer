import copy from './reverie-copy.json';
import { atlasFor, journalFor, painting } from './reverie-pages';
import { createAmbience } from './reverie-audio';
import { createPainter } from './reverie-paint';
import { sceneSeed } from './reverie-stage';
import styles from './reverie-reader.css';

const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const arrow = icon('M3 12h17m-7-7 7 7-7 7');
const template = `
  <div class="rv-stage">
    <div class="rv-land" aria-hidden="true"><canvas></canvas></div>
    <div class="rv-head">
      <span class="rv-brand">${icon('M20.9 13A9 9 0 0 1 11 3a9 9 0 1 0 9.9 10ZM18 3v6m-3-3h6')}Noctalia</span>
      <button class="rv-audio">${icon('M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4')}<span></span></button>
      <button class="rv-pause">${icon('M8 5v14m8-14v14')}${icon('m7 4 12 8-12 8Z')}</button>
      <button class="rv-close" autofocus>${icon('m6 6 12 12M18 6 6 18')}</button>
    </div>
    <div class="rv-copy">
      <div class="rv-verse" aria-live="polite" aria-atomic="true">
        <p class="rv-line"><span class="rv-time"></span><span class="rv-count"></span></p>
        <h2 class="rv-title" id="rv-title"></h2>
        <p class="rv-extract"></p>
      </div>
      <div class="rv-actions">
        <button class="rv-read" aria-expanded="false" aria-controls="rv-extract">
          ${icon('M12 6C9 4 6 4 2 4v14q6-.5 10 2 4-2.5 10-2V4c-4 0-7 0-10 2v14')}<span></span>
        </button>
        <button class="rv-switch"></button>
      </div>
    </div>
    <div class="rv-controls" role="group">
      <button class="rv-prev">${arrow}</button><div class="rv-picks"></div><button class="rv-next">${arrow}</button>
    </div>
  </div>`;

// Only one canvas is redrawn at a time, independently of screen refresh rate.
function makePlayer(dialog, seed) {
  const land = dialog.querySelector('.rv-land');
  const canvas = land.querySelector('canvas');
  let id;
  let draw;
  let painting;
  let frame;
  let last = 0;
  let t = 0;
  let width;
  let height;
  let playing = false;
  function paint(now) {
    if (!last || now - last >= 1000 / 30 - 1) {
      if (last) t += Math.min(.08, (now - last) / 1000);
      last = now;
      draw(width, height, t, frame);
    }
    if (playing && !document.hidden) id = requestAnimationFrame(paint);
  }
  function stop() {
    cancelAnimationFrame(id);
    last = 0;
  }
  function resize() {
    stop();
    width = land.clientWidth;
    height = land.clientHeight;
    frame = null;
    if (painting?.naturalWidth) {
      // Map light sources in the artwork to its actual CSS crop.
      const style = getComputedStyle(painting);
      const [x, y] = style.objectPosition.split(' ').map(value => parseFloat(value) / 100);
      const fit = style.objectFit === 'contain' ? Math.min : Math.max;
      const scale = fit(painting.clientWidth / painting.naturalWidth, painting.clientHeight / painting.naturalHeight);
      frame = {
        scale,
        x: painting.offsetLeft + (painting.clientWidth - painting.naturalWidth * scale) * x,
        y: painting.offsetTop + (painting.clientHeight - painting.naturalHeight * scale) * y,
      };
    }
    if (draw && !document.hidden) paint(0);
  }
  return {
    stop, resize,
    select(chapter, index, motion, image) {
      playing = motion;
      painting = chapter.src && image;
      draw = createPainter(canvas, chapter.motif, seed + 7919 * index);
      resize();
    },
  };
}

function accessibleName(button, name) {
  button.setAttribute('aria-label', name);
  button.title = name;
}

export function openReader(trigger) {
  if (document.querySelector('.rv-reader[open]')) return;
  const language = document.documentElement.lang.toLowerCase();
  const locale = copy[language] || copy.en;
  const { page, motif } = trigger.dataset;
  const atlas = atlasFor(motif);
  const dreams = journalFor(locale, motif);
  const dialog = document.createElement('dialog');
  dialog.className = 'rv-reader';
  dialog.setAttribute('data-lenis-prevent', '');
  dialog.setAttribute('aria-labelledby', 'rv-title');
  dialog.innerHTML = template;
  const css = document.createElement('style');
  css.textContent = styles;
  dialog.prepend(css);
  const part = name => dialog.querySelector('.rv-' + name);
  const controls = part('controls');
  const verse = part('verse');
  const title = part('title');
  const extract = part('extract');
  extract.id = 'rv-extract';
  const sound = part('audio');
  const pause = part('pause');
  const read = part('read');
  const change = part('switch');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const player = makePlayer(dialog, sceneSeed(page));
  const ambience = createAmbience();
  const pictures = new Map();
  let stopped = media.matches;
  let audible = false;
  let reading = false;
  let chapters;
  let selected;
  let transition;
  let shimmer;
  let start;

  function setSound(on) {
    audible = on;
    if (on) ambience.play(chapters[selected].motif);
    else ambience.stop();
    const label = on ? locale.mute : locale.sound;
    accessibleName(sound, label);
    sound.querySelector('span').textContent = label;
    sound.setAttribute('aria-pressed', String(on));
  }

  function showText(full) {
    const chapter = chapters[selected];
    reading = full;
    dialog.classList.toggle('rv-reading', full);
    extract.textContent = full ? chapter.detail : chapter.intro;
    extract.scrollTop = 0;
    extract.tabIndex = full ? 0 : -1;
    read.setAttribute('aria-expanded', String(full));
    read.querySelector('span').textContent = full ? locale.back : chapters === atlas ? locale.readScene : locale.read;
    if (full) extract.focus({ preventScroll: true });
  }

  function updateMotion() {
    pause.setAttribute('aria-pressed', String(stopped));
    accessibleName(pause, stopped ? locale.play : locale.pause);
    const chapter = chapters[selected];
    player.select(chapter, selected, !stopped && !media.matches, pictures.get(chapter));
  }

  // Decode before the dissolve. A late image from a superseded request
  // cannot replace the selected scene, even after switching collections.
  async function showImage(chapter) {
    if (!pictures.has(chapter)) {
      const image = painting(chapter);
      image.dataset.scene = chapter.picture ? 'symbol' : chapter.motif;
      pictures.set(chapter, image);
      part('land').prepend(image.parentElement || image);
    }
    const image = pictures.get(chapter);
    try { await image.decode(); } catch { /* The story is readable without its image. */ }
    if (!dialog.open || chapter !== chapters[selected]) return;
    for (const other of pictures.values()) other.classList.toggle('rv-current', other === image && image.naturalWidth > 0);
    updateMotion();
    part('land').classList.remove('rv-waiting');
    const canvas = dialog.querySelector('canvas');
    if (!stopped && canvas.animate) {
      shimmer = canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 760, easing: 'ease-in-out' });
    }
  }

  function select(index, step = 0) {
    selected = (index + chapters.length) % chapters.length;
    const chapter = chapters[selected];
    const isAtlas = chapters === atlas;
    const label = isAtlas ? locale.scene : locale.journal;
    part('time').textContent = chapter.time || label;
    part('count').textContent = (isAtlas ? '' : label + '  ') + (selected + 1) + ' / ' + chapters.length;
    title.textContent = chapter.title;
    if (chapter.accent) {
      const em = document.createElement('em');
      em.textContent = chapter.accent;
      title.append(' ', em);
    }
    dialog.classList.toggle('rv-long', chapter.title.length > 12 || chapter.accent?.length > 13);
    showText(false);
    Array.from(part('picks').children).forEach((item, i) => {
      if (i === selected) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
    transition?.cancel();
    shimmer?.cancel();
    if (step && !stopped && !media.matches && verse.animate) {
      transition = verse.animate([{ opacity: .48, transform: 'translateX(' + step * 12 + 'px)' },
        { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
    }
    player.stop();
    part('land').classList.add('rv-waiting');
    showImage(chapter);
    if (audible) setSound(true);
  }

  function collection(items) {
    chapters = items;
    const isAtlas = items === atlas;
    dialog.classList.toggle('rv-atlas', isAtlas);
    change.hidden = !atlas.length;
    change.textContent = isAtlas ? locale.journal : atlas[0]?.title || '';
    controls.setAttribute('aria-label', isAtlas ? locale.atlas : locale.journal);
    const picks = part('picks');
    picks.replaceChildren();
    chapters.forEach((chapter, i) => {
      const item = document.createElement('button');
      accessibleName(item, isAtlas && i ? chapter.intro : [chapter.title, chapter.accent].join(' ').trim());
      const image = painting(chapter, true);
      image.dataset.scene = isAtlas ? 'symbol' : chapter.motif;
      item.append(image);
      item.onclick = () => select(i, Math.sign(i - selected));
      picks.append(item);
    });
    select(0);
  }

  const preference = () => {
    stopped = media.matches;
    if (stopped) {
      transition?.cancel();
      shimmer?.cancel();
    }
    pause.hidden = media.matches;
    updateMotion();
  };
  const visibility = () => {
    if (document.hidden) setSound(false);
    player.resize();
  };
  const dismiss = () => dialog.close();
  const move = direction => {
    if (reading && document.activeElement === extract) read.focus({ preventScroll: true });
    select(selected + direction, direction);
  };
  part('prev').onclick = () => move(-1);
  part('next').onclick = () => move(1);
  part('close').onclick = dismiss;
  read.onclick = () => showText(!reading);
  change.onclick = () => collection(chapters === atlas ? dreams : atlas);
  accessibleName(part('prev'), locale.previous);
  accessibleName(part('next'), locale.next);
  accessibleName(part('close'), locale.close);
  pause.hidden = media.matches;
  pause.onclick = () => { stopped = !stopped; updateMotion(); };
  sound.hidden = !window.AudioContext;
  sound.onclick = () => setSound(!audible);
  setSound(false);

  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }
  };
  dialog.ontouchstart = event => { start = event.touches.length === 1 ? event.touches[0] : null; };
  dialog.ontouchend = event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.65 * Math.abs(dy)) move(-Math.sign(dx));
    start = null;
  };
  const signal = () => document.dispatchEvent(new Event('dream-dialog-change'));
  const cleanup = () => {
    player.stop();
    ambience.close();
    window.removeEventListener('resize', player.resize);
    window.removeEventListener('pagehide', dismiss);
    document.removeEventListener('visibilitychange', visibility);
    media.removeEventListener('change', preference);
    dialog.remove();
    document.documentElement.classList.remove('rv-active');
    signal();
    trigger.focus({ preventScroll: true });
  };
  dialog.onclose = cleanup;
  document.body.append(dialog);
  try {
    dialog.showModal();
    document.documentElement.classList.add('rv-active');
    collection(atlas.length ? atlas : dreams);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('resize', player.resize);
    window.addEventListener('pagehide', dismiss);
    media.addEventListener('change', preference);
    signal();
  } catch (error) {
    cleanup();
    throw error;
  }
}
