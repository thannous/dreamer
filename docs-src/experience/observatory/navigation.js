// An open modal makes its siblings inert. Move the site's live navbar into
// the dialog, keeping its event handlers, one set of IDs and the same menus.
export function atlasNavigation(dialog) {
  const navbar = document.getElementById('navbar');
  const slot = document.createComment('navbar');
  navbar.before(slot);
  const links = Array.from(navbar.querySelectorAll('[data-explore]'), link =>
    [link, link.getAttribute('aria-current')]);
  const languages = Array.from(navbar.querySelectorAll('a[hreflang]'), link =>
    [link, link.getAttribute('href')]);
  let opener;

  function select(place) {
    const hash = place === 'observatory' ? '#atlas' : '#atlas-' + place;
    for (const [link, href] of languages) link.setAttribute('href', href + hash);
  }

  function show() {
    if (navbar.contains(document.activeElement)) opener = document.activeElement;
    for (const [link] of links) {
      if (link.hasAttribute('data-open-atlas')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    dialog.prepend(navbar);
  }

  function restore() {
    // Back/forward can leave a menu expanded. Dismiss it in its own scope
    // before moving the navbar, so neither the map nor the reader stays inert.
    for (const button of navbar.querySelectorAll('button[aria-expanded="true"]')) button.click();
    slot.before(navbar);
    for (const [link, current] of links) {
      if (current) link.setAttribute('aria-current', current);
      else link.removeAttribute('aria-current');
    }
    for (const [link, href] of languages) link.setAttribute('href', href);
    opener?.focus({ preventScroll: true });
    opener = null;
  }

  return { select, show, restore };
}
