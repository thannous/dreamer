import { createDreamOrbit } from './dream-orbit.js';
import { attachDreamDrag } from './dream-drag.js';

function dreamArrows(move) {
  const labels = {
    en: ['Previous dream', 'Next dream'], fr: ['Rêve précédent', 'Rêve suivant'],
    de: ['Vorheriger Traum', 'Nächster Traum'], es: ['Sueño anterior', 'Sueño siguiente'],
    it: ['Sogno precedente', 'Sogno successivo'], pt: ['Sonho anterior', 'Próximo sonho'],
  };
  const names = labels[document.documentElement.lang.slice(0, 2)] || labels.en;
  return [-1, 1].map((direction, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'oh-dream-nav oh-gallery' + (direction < 0 ? '-prev' : '-next');
    button.textContent = direction < 0 ? '←' : '→';
    button.setAttribute('aria-label', names[index]);
    button.addEventListener('click', event => move(direction, event));
    return button;
  });
}

// Keep the original article and its reader. Only the caption changes at the
// second stop, so the painting, title and focus stay put on a round trip.
export function createDreamGallery(stage, map, title) {
  const write = stage.querySelector('.oh-dream-write');
  const orbit = createDreamOrbit(stage);
  const slots = [...stage.querySelectorAll('.oh-dream-slot')];
  const entries = slots.map(slot => {
    const card = slot.querySelector('.oh-dream');
    const image = card.querySelector('.oh-dream-img');
    const portrait = document.createElement('div');
    portrait.className = 'oh-portrait';
    image.before(portrait);
    const frame = document.createElement('div');
    frame.className = 'oh-portrait-frame';
    frame.append(image);
    portrait.append(frame);
    const excerpt = card.querySelector('.oh-dream-excerpt');
    const open = card.querySelector('.oh-dream-open');
    open.textContent = card.querySelector('summary').textContent;
    const caption = document.createElement('div');
    caption.className = 'oh-gallery-caption';
    excerpt.before(caption);
    caption.append(excerpt, open);
    const analysis = document.createElement('div');
    analysis.className = 'oh-analysis-demo';
    analysis.innerHTML = '<p class="oh-analysis-insight"></p><p class="oh-analysis-question"></p>';
    analysis.firstElementChild.textContent = excerpt.dataset.insight;
    analysis.lastElementChild.textContent = excerpt.dataset.question;
    caption.after(analysis);
    return { slot, card, body: excerpt.closest('.oh-dream-body'), image, portrait, lens: frame, caption, excerpt, open, analysis };
  });
  const controls = document.createElement('div');
  controls.className = 'oh-gallery-controls';
  const position = document.createElement('span');
  position.className = 'sr-only';
  position.setAttribute('aria-live', 'polite');
  position.setAttribute('aria-atomic', 'true');
  let selected = -1;
  let phase = 0;
  let onMapSelection;
  const render = () => {
    const { caption, analysis, open } = entries[selected];
    const active = document.activeElement;
    caption.inert = phase !== 0;
    analysis.inert = phase !== 1;
    prev.disabled = phase === 2 && selected === 0;
    next.disabled = phase === 2 && selected === entries.length - 1;
    if ((phase !== 0 && open === active) || (active === prev && prev.disabled) || (active === next && next.disabled)) {
      (next.disabled ? prev : next).focus({ preventScroll: true });
    }
  };
  const show = index => {
    if (selected === index) return;
    const prev = entries[selected];
    const next = entries[index];
    // Moving the map into a different article detaches its focused star.
    const active = document.activeElement;
    const restoreStar = phase === 2 && map.contains(active);
    entries.forEach(({ slot }, i) => { slot.hidden = i !== index; });
    selected = index;
    orbit.select(next);
    next.body.prepend(title);
    next.body.append(write);
    next.card.append(map);
    render();
    position.textContent = next.body.querySelector('.oh-dream-title').textContent;
    if (restoreStar || active === write) active.focus({ preventScroll: true });
    else if (active === prev?.open && phase === 0) next.open.focus({ preventScroll: true });
  };
  const move = (direction, event) => {
    const target = selected + direction;
    if (phase === 2 && (target < 0 || target >= entries.length)) return;
    show((target + entries.length) % entries.length);
    if (phase === 2) onMapSelection?.(event?.detail === 0);
  };
  const [prev, next] = dreamArrows(move);
  controls.append(prev, position, next);
  stage.append(controls);
  const detach = attachDreamDrag(stage, move);
  const onKey = event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1, event);
  };
  stage.addEventListener('keydown', onKey);
  show(0);
  return {
    get index() { return selected; },
    set onMapSelection(callback) { onMapSelection = callback; },
    update(step, position) {
      if (phase !== step) {
        phase = step;
        render();
      }
      orbit.update(position, step === 2);
    },
    destroy() {
      detach();
      orbit.destroy();
      stage.prepend(write);
      stage.removeEventListener('keydown', onKey);
      controls.remove();
      entries.forEach(({ slot, card, image, portrait, caption, excerpt, open, analysis }) => {
        slot.hidden = false;
        image.style.transform = '';
        portrait.replaceWith(image);
        caption.replaceWith(excerpt);
        open.textContent = '';
        card.append(open);
        analysis.remove();
      });
    },
  };
}
