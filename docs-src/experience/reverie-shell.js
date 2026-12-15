// The generated launcher lives in the deferred site shell. No player, audio,
// illustration or canvas on the critical path of the home page.
const trigger = document.querySelector('.rv-open');
if (trigger && typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype.showModal) {
  trigger.hidden = false;
  let notice;
  trigger.addEventListener('click', async () => {
    if (trigger.matches('[aria-busy]')) return;
    notice?.remove();
    trigger.setAttribute('aria-busy', 'true');
    try {
      const { openReader } = await import('./reverie-reader');
      openReader(trigger);
    } catch (error) {
      // A stale or offline dynamic import must not strand the rest of the site.
      console.warn('Noctalia', error);
      const message = document.createElement('div');
      notice = message;
      message.className = 'rv-notice';
      message.setAttribute('role', 'status');
      document.body.append(message);
      message.textContent = trigger.dataset.unavailable;
      setTimeout(() => message.remove(), 6000);
    } finally {
      trigger.removeAttribute('aria-busy');
    }
  });

  // The landing and living atlas already have their own animation and pause
  // controls. Keep the reader available without drawing a second sky.
  const link = navigator.connection;
  if (trigger.dataset.page !== 'page.home' && 'IntersectionObserver' in window &&
      !link?.saveData && !/2g|3g/.test(link?.effectiveType || '') && navigator.hardwareConcurrency > 2) {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const hero = document.querySelector('.reading-header > figure[data-image-seo-role="editorial"]')
      || document.querySelector('[data-image-seo-hero], .blog-premium-hero, main > h1:first-child');
    if (hero && !hero.matches('.symbol-hero--living, .ob-map')) {
      const observer = new IntersectionObserver(async ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        // Keep the hero still while its full-screen atlas cover settles over it.
        // Cancellation (back, reduced motion) must also release the scene.
        const arrival = document.querySelector('.ob-landing');
        if (arrival) await Promise.allSettled(arrival.getAnimations().map(animation => animation.finished));
        if (media.matches || document.hidden) {
          observe();
          return;
        }
        const { lightHero } = await import('./reverie-stage').catch(() => ({}));
        lightHero?.(hero, trigger, media);
      });
      const observe = () => {
        if (media.matches) media.addEventListener('change', observe, { once: true });
        else if (document.hidden) document.addEventListener('visibilitychange', observe, { once: true });
        else observer.observe(hero);
      };
      if (document.readyState === 'complete') observe();
      else window.addEventListener('load', observe, { once: true });
    }
  }
}
