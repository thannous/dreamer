/** One horizontal swipe turns one page. Native pan-y and pinch zoom stay available. */
export function attachDreamDrag(stage, move) {
  let start = null;
  let suppressClick = false;
  function release() {
    const id = start?.pointerId;
    start = null;
    if (id !== undefined && stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
  function cancel(event) {
    if (event.pointerId === start?.pointerId) release();
  }
  const handlers = {
    pointerdown(event) {
      if (event.button !== 0 || !event.isPrimary || start) return;
      suppressClick = false;
      if (event.target.closest('button:not(.oh-dream-open), a, summary')) return;
      start = event;
    },
    pointermove(event) {
      if (event.pointerId !== start?.pointerId) return;
      const x = Math.abs(event.clientX - start.clientX);
      const y = Math.abs(event.clientY - start.clientY);
      if (Math.max(x, y) < 8) return;
      if (y >= x) return release();
      if (!stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
    },
    pointerup(event) {
      if (event.pointerId !== start?.pointerId) return;
      const dx = event.clientX - start.clientX;
      const dy = event.clientY - start.clientY;
      release();
      if (Math.abs(dx) < 44 || Math.abs(dx) <= 1.4 * Math.abs(dy)) return;
      suppressClick = true;
      move(dx < 0 ? 1 : -1);
    },
    pointercancel: cancel,
    pointerleave: cancel,
    lostpointercapture(event) {
      // Touch capture can transfer from the open button to the stage.
      if (event.target === stage) cancel(event);
    },
    click(event) {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
  for (const [type, handler] of Object.entries(handlers)) stage.addEventListener(type, handler, type === 'click');
  return () => {
    for (const [type, handler] of Object.entries(handlers)) stage.removeEventListener(type, handler, type === 'click');
    release();
  };
}
