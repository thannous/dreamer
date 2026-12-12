// The cover is a working deep link until the shared reader is ready.
// Keep the choice manual, including on reduced-motion and data-saving devices.
export function initDreamPreview(open) {
  const preview = document.querySelector('.oh-preview');
  if (!preview || !open) return;
  const samples = Array.from(preview.querySelectorAll('.oh-sample'));
  const controls = preview.querySelector('.oh-preview-controls');
  const dots = controls.querySelectorAll('.oh-preview-dots span');
  const stars = preview.querySelector('.oh-stars');
  let selected = 0;
  let turns = 0;
  let revision = 0;
  let backdrop;

  // Keep the last painted image under the new one until it has decoded and
  // faded in. Only the image moves, never a second link or announcement.
  const restore = () => {
    if (backdrop) backdrop.link.prepend(backdrop.image);
    backdrop = null;
  };

  const select = async (step) => {
    const change = ++revision;
    const next = (selected + step + samples.length) % samples.length;
    const previous = samples[selected];
    const link = samples[next];
    if (!previous.classList.contains('is-waiting')) {
      restore();
      backdrop = { link: previous, image: previous.querySelector('img') };
    }
    previous.hidden = true;
    previous.classList.remove('is-arriving', 'is-waiting');
    dots[selected].classList.remove('is-current');
    selected = next;
    link.hidden = false;
    dots[next].classList.add('is-current');

    // Count steps, not indices, so crossing the last cover keeps the direction.
    turns += step;
    preview.style.setProperty('--oh-step', step);
    stars.style.setProperty('--oh-turn', `${turns / samples.length}turn`);

    if (backdrop.link === link) return restore();
    const image = link.querySelector('img');
    link.prepend(backdrop.image);
    link.classList.add('is-waiting');
    image.loading = 'eager';
    try {
      await image.decode();
    } catch {
      // The title and reader must remain usable if an illustration fails.
    }
    if (change !== revision) return;
    link.classList.remove('is-waiting');
    link.classList.add('is-arriving');
    const arrival = image.getAnimations?.().find(animation => animation.animationName === 'oh-cover-in');
    if (arrival) await arrival.finished.catch(() => {});
    if (change !== revision) return;
    link.classList.remove('is-arriving');
    restore();
  };

  // A reversal cancels one transition and starts another at the current angle.
  for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) {
    stars.addEventListener(type, (event) => {
      if (event.target === stars) stars.classList.toggle('is-turning', type === 'transitionrun');
    });
  }

  samples.forEach((link) => {
    const card = document.getElementById(link.hash.slice(1));
    if (!card) return;
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(card, link, link);
    });
  });
  for (const button of controls.querySelectorAll('button')) {
    button.addEventListener('click', () => select(Number(button.dataset.step)));
  }
  preview.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const onCover = document.activeElement === samples[selected];
    select(event.key === 'ArrowLeft' ? -1 : 1);
    if (onCover) samples[selected].focus({ preventScroll: true });
  });
  controls.hidden = false;
}
