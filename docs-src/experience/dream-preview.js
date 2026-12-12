// The cover is a working deep link until the shared reader is ready.
// Keep the choice manual, including on reduced-motion and data-saving devices.
export function initDreamPreview(open) {
  const preview = document.querySelector('.oh-preview');
  if (!preview || !open) return;
  const samples = Array.from(preview.querySelectorAll('.oh-sample'));
  const controls = preview.querySelector('.oh-preview-controls');
  const dots = controls.querySelectorAll('.oh-preview-dots span');
  let selected = 0;

  const select = (step) => {
    const next = (selected + step + samples.length) % samples.length;
    samples[selected].hidden = true;
    samples[selected].classList.remove('is-arriving');
    dots[selected].classList.remove('is-current');
    selected = next;
    samples[next].hidden = false;
    samples[next].classList.add('is-arriving');
    dots[next].classList.add('is-current');
  };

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
