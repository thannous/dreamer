(() => {
  const section = document.querySelector('#scenes');
  const buttons = [...section.querySelectorAll('.choix')];
  const panels = buttons.map((button) => document.getElementById(button.getAttribute('aria-controls')));
  const wide = matchMedia('(min-width:960px)');
  const viewer = document.querySelector('#lecteur');
  const opener = document.querySelector('.open-scenes');
  const page = viewer.querySelector('.planche');
  const counter = viewer.querySelector('#compteur');
  // Keep old links to individual variations and radio controls working.
  const hashIndex = () => {
    const hash = location.hash.slice(1);
    const localized = buttons.findIndex(button =>
      [button.id, button.dataset.legacy, 'atlas-' + button.id].includes(hash)
    );
    return localized >= 0 ? localized : buttons.findIndex(button => 'atlas-scene-' + button.dataset.scene === hash);
  };
  const redirects = new Map(Array.from(document.querySelectorAll('[data-alias]'), node => ['#' + node.dataset.alias, node]));
  redirects.set('#variations', section);
  if (document.documentElement.lang === 'fr') redirects.set('#repas', document.getElementById('meaning'));
  const nav = document.getElementById('navbar');
  const hero = document.querySelector('.symbol-hero');
  if (nav && hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => nav.classList.toggle('atlas-nav-solid', !entry.isIntersecting), {
      rootMargin: '-' + Math.round(nav.getBoundingClientRect().height) + 'px 0px 0px 0px',
    }).observe(hero);
  }
  let current = -1;
  let last = 0;
  let slide = 0;

  // Les images des scènes et des symboles associés attendent dans un <template> : le chargement différé
  // du navigateur les demanderait dès l'ouverture, en même temps que le tableau d'en-tête. Elles sont
  // montées une fois la page chargée ou au premier défilement ; le navigateur ne demande ensuite que les
  // plus proches. Leur copie <noscript> part tout de suite : son HTML brut s'ajouterait au texte des boutons.
  const waiting = Array.from(document.querySelectorAll('.mini > noscript, .paysage > noscript'), copy => {
    const art = copy.previousElementSibling;
    copy.remove();
    return art;
  });
  function mountArt() {
    for (const art of waiting.splice(0)) art.replaceWith(art.content);
    panels[current]?.querySelector('.peinture')?.setAttribute('loading', 'eager');
  }
  // Une page ouverte sur une ancre ou déjà près des scènes les montre tout de suite.
  if (location.hash || section.getBoundingClientRect().top < innerHeight + 240) mountArt();
  else for (const type of ['load', 'scroll', 'resize']) window.addEventListener(type, mountArt, { once: true, passive: true });

  function choose(i, align = false, focus = false) {
    current = i;
    if (i !== -1) last = i;
    for (const [j, button] of buttons.entries()) {
      button.setAttribute('aria-expanded', String(i === j));
      if (i === j) panels[j].querySelector('.peinture')?.setAttribute('loading', 'eager');
      panels[j].hidden = i !== j;
    }
    if (i < 0) return;
    if (focus) buttons[i].focus({ preventScroll: true });
    if (align) {
      const target = wide.matches ? section : buttons[i];
      const rect = target.getBoundingClientRect();
      if (focus || location.hash !== '#' + buttons[i].id || rect.top < 78 || rect.top > innerHeight * 0.3)
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function goToHash(focus) {
    const index = hashIndex();
    if (index >= 0) choose(index, true, focus);
    else if (redirects.has(location.hash)) {
      const target = redirects.get(location.hash);
      const more = target.querySelector('.reading-more');
      if (more) more.open = true;
      (more || target).scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  // Native lazy loading may fetch every alternate view while the reader
  // is still on the cover. Mount decorative copies only near the list.
  function addThumbnails() {
    for (const template of section.querySelectorAll('.mini template')) template.replaceWith(template.content);
  }
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      mountArt();
      addThumbnails();
    }, { rootMargin: '240px' });
    near.observe(section);
  } else addThumbnails();

  choose(hashIndex() >= 0 ? hashIndex() : wide.matches ? 0 : -1);
  section.classList.add('ready');
  wide.addEventListener('change', () => choose(wide.matches && current < 0 ? last : current));
  window.addEventListener('hashchange', () => goToHash(true));
  window.addEventListener('load', () => {
    goToHash(false);
  });
  buttons.forEach((button, i) => {
    button.addEventListener('click', () => {
      const selected = i === current && !wide.matches ? -1 : i;
      choose(selected, !wide.matches || section.getBoundingClientRect().top < -80);
      const hash = selected < 0 ? '#scenes' : '#' + button.id;
      if (location.hash !== hash) history.replaceState(null, '', hash);
    });
    button.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? buttons.length - 1
            : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus();
      if (wide.matches) buttons[next].click();
    });
  });
  // Les liens de lecture ouvrent une seule scène sans changer la sélection de l’atlas.
  const viewerLabel = viewer.getAttribute('aria-label');
  const closeButton = viewer.querySelector('.fermer');
  const sheet = matchMedia('(max-width: 767px)');
  let reading = null;
  let gesture = null;

  document.querySelectorAll('#faq .jump, #meaning a[href^="#scene-"]').forEach((link) => {
    const index = buttons.findIndex((button) => '#' + button.id === link.hash);
    if (index < 0 || !viewer.showModal) return;
    link.setAttribute('aria-haspopup', 'dialog');
    link.setAttribute('aria-controls', viewer.id);
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      reading = { link, href: location.href, scroll: window.scrollY, top: link.getBoundingClientRect().top };
      viewer.classList.add('apercu');
      viewer.setAttribute('aria-label', buttons[index].innerText.trim());
      show(index);
      page.scrollTop = 0;
      viewer.showModal();
      closeButton.focus({ preventScroll: true });
    });
  });
  const outside = (event) => {
    if (event.target !== viewer) return false;
    const r = viewer.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  };
  let onBackdrop = false;
  viewer.addEventListener('pointerdown', (event) => {
    onBackdrop = !!reading && outside(event);
  });
  viewer.addEventListener('click', (event) => {
    if (onBackdrop && outside(event)) viewer.close();
    onBackdrop = false;
  });

  // Laisser le texte défiler normalement. Seul un geste vers le bas, en haut du volet, le ferme.
  function resetGesture() {
    gesture = null;
    viewer.removeAttribute('data-drag');
    viewer.style.removeProperty('--descente');
  }
  viewer.addEventListener(
    'touchstart',
    (event) => {
      resetGesture();
      if (
        !reading ||
        !sheet.matches ||
        event.touches.length !== 1 ||
        page.scrollTop > 0 ||
        !page.contains(event.target)
      )
        return;
      const t = event.touches[0];
      gesture = { x: t.clientX, y: t.clientY, distance: 0 };
    },
    { passive: true },
  );
  viewer.addEventListener(
    'touchmove',
    (event) => {
      if (!gesture) return;
      if (event.touches.length !== 1 || page.scrollTop > 0) return resetGesture();
      const t = event.touches[0];
      const distance = t.clientY - gesture.y;
      if (!gesture.distance) {
        if (Math.abs(distance) < 5) return;
        if (distance < 0 || Math.abs(t.clientX - gesture.x) > distance) return resetGesture();
      }
      if (event.cancelable) event.preventDefault();
      gesture.distance = Math.max(0, distance);
      viewer.setAttribute('data-drag', '');
      viewer.style.setProperty('--descente', gesture.distance + 'px');
    },
    { passive: false },
  );
  viewer.addEventListener('touchcancel', resetGesture);
  viewer.addEventListener('touchend', () => {
    if (!gesture) return;
    if (gesture.distance > Math.min(88, viewer.offsetHeight * 0.16)) viewer.close();
    resetGesture();
  });

  if (!viewer.showModal) {
    opener.hidden = true;
    return;
  }
  let moved = null;
  function putBack() {
    if (!moved) return;
    moved.slot.replaceWith(moved.art);
    moved = null;
  }
  function show(n) {
    mountArt();
    putBack();
    slide = (n + buttons.length) % buttons.length;
    const art = panels[slide].querySelector('.paysage');
    const text = panels[slide].querySelector('.sens-scene').cloneNode(true);
    const slot = document.createElement('div');
    slot.className = 'paysage place-reservee';
    art.replaceWith(slot);
    moved = { slot, art };
    art.querySelector('img').loading = 'eager';
    counter.textContent =
      document.querySelector('.symbol-heading').textContent.trim() + ' · ' + (slide + 1) + ' / ' + buttons.length;
    const title = document.createElement('p');
    title.className = 'nom-scene';
    title.textContent = buttons[slide].querySelector('.scene-label').textContent;
    if (!text.querySelector('.scene-context') && text.querySelector('h3').textContent !== title.textContent) text.prepend(title);
    page.replaceChildren(art, text);
    viewer.scrollTop = 0;
    page.scrollTop = 0;
  }
  opener.addEventListener('click', () => {
    show(last);
    viewer.showModal();
  });
  viewer.querySelector('.fermer').addEventListener('click', () => viewer.close());
  viewer.querySelector('.precedente').addEventListener('click', () => show(slide - 1));
  viewer.querySelector('.suivante').addEventListener('click', () => show(slide + 1));
  viewer.addEventListener('keydown', (e) => {
    if (reading) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      show(slide + (e.key === 'ArrowRight' ? 1 : -1));
    }
  });
  viewer.addEventListener('close', () => {
    if (viewer.open) return;
    putBack();
    if (reading) {
      const { link, top, scroll, href } = reading;
      reading = null;
      resetGesture();
      viewer.classList.remove('apercu');
      viewer.setAttribute('aria-label', viewerLabel);
      page.replaceChildren();
      // A hash navigation can finish between Escape and the queued close event.
      if (location.href !== href) return;
      link.focus({ preventScroll: true });
      const delta = link.getBoundingClientRect().top - top;
      if (Math.abs(delta) > 0.5) {
        window.scrollTo({
          top: link.getClientRects().length ? window.scrollY + delta : scroll,
          behavior: 'instant',
        });
      }
      return;
    }
    choose(slide);
    if (hashIndex() >= 0) history.replaceState(null, '', '#' + buttons[slide].id);
    opener.focus({ preventScroll: true });
  });
})();

// Déplacer le bloc et son entrée de sommaire ensemble, sans dupliquer l’ancre.
(() => {
  const desktop = matchMedia('(min-width:1024px)');
  const questions = document.getElementById('questions');
  const meaning = document.getElementById('meaning');
  const following = document.getElementById('faq') || document.querySelector('.reading-related');
  const questionsItem = document.querySelector('.atlas-index a[href="#questions"]').closest('li');
  const scenesItem = document.querySelector('.atlas-index a[href="#scenes"]').closest('li');

  function placeQuestions() {
    if (desktop.matches) {
      meaning.after(questions);
      scenesItem.before(questionsItem);
    } else {
      following.before(questions);
      scenesItem.after(questionsItem);
    }
  }

  if (desktop.matches) placeQuestions();
  desktop.addEventListener('change', placeQuestions);
})();
