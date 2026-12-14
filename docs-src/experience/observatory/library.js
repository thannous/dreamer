export function enableSearch() {
  const buttons = document.querySelectorAll('.ob-search, .ob-find');
  const dialog = document.getElementById('ob-library');
  if (!dialog.showModal) return;
  const field = dialog.querySelector('input');
  const empty = dialog.querySelector('p');
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '')
    .toLocaleLowerCase(document.documentElement.lang).replace(/[\p{P}\s]+/gu, ' ').trim();
  const data = JSON.parse(dialog.querySelector('script').textContent);
  const groups = Array.from(dialog.querySelectorAll('[data-results]'), section => ({
    section,
    list: section.querySelector('ul'),
    items: data[section.dataset.results].map(([label, url]) => ({ label, url, key: normalize(label) })),
  }));

  function search() {
    const query = normalize(field.value);
    const terms = query.split(' ');
    let found = false;
    for (const { section, list, items } of groups) {
      const results = query
        ? items.filter(item => terms.every(word => item.key.includes(word)))
          .sort((a, b) => Number(b.key.startsWith(query)) - Number(a.key.startsWith(query)))
        : items.slice(0, 4);
      section.hidden = !results.length;
      found ||= results.length > 0;
      list.replaceChildren(...results.map(({ label, url }) => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = url;
        link.textContent = label;
        li.append(link);
        return li;
      }));
    }
    empty.hidden = found;
    dialog.scrollTop = 0;
  }

  let opener;
  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener('click', () => {
      opener = button;
      field.value = '';
      search();
      dialog.showModal();
      document.documentElement.classList.add('ob-searching');
    });
  }
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('ob-searching');
    if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
  });
  field.addEventListener('input', search);
  dialog.addEventListener('click', event => {
    if (event.target.closest('a') || event.target === dialog) dialog.close();
  });
  field.addEventListener('keydown', event => {
    const first = dialog.querySelector('a');
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      first?.click();
    }
    if (event.key === 'ArrowDown') first?.focus();
  });
}
