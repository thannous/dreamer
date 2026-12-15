// Opaque origin, no storage or network. The only message from the sheet
// requests dismissal. The parent (including analytics) cannot read a draft.
function sheetMarkup(template) {
  const language = document.documentElement.lang.replace(/[^a-z-]/gi, '');
  // Sandbox styles cannot inherit the page's palette.
  const theme = getComputedStyle(document.documentElement);
  const tokens = ['ivory', 'champagne', 'on-champagne', 'line-strong', 'control', 'radius-pill', 'text-lg']
    .map(name => '--oh-' + name + ':' + theme.getPropertyValue('--oh-' + name)).join(';');
  return `<!doctype html><html lang="${language}">
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <style>
      :root { ${tokens} }
      html,body { height:100%; margin:0; }
      body { display:flex; flex-direction:column; gap:1rem; color:var(--oh-ivory); }
      textarea {
        flex:1; min-height:0; padding:0 .5rem; resize:none; border:none;
        font:var(--oh-text-lg)/1.8 Georgia,serif; color:inherit; caret-color:var(--oh-champagne);
        background:repeating-linear-gradient(transparent 0 calc(1.8em - 1px), var(--oh-line-strong) calc(1.8em - 1px) 1.8em);
      }
      textarea::placeholder { color:var(--oh-champagne); font-style:italic; }
      :focus-visible { outline:1px solid var(--oh-champagne); outline-offset:-2px; }
      button {
        align-self:center; min-height:var(--oh-control); padding:.65rem 1.25rem; border-radius:var(--oh-radius-pill);
        border:0; background:var(--oh-champagne); color:var(--oh-on-champagne); font:500 1rem/1.3 system-ui; cursor:pointer;
      }
      button:focus-visible { outline-color:var(--oh-on-champagne); outline-offset:-4px; }
      button:disabled { opacity:.55; cursor:default; }
      @media(max-height:150px) { body { gap:.25rem; } }
    </style>
    ${template.innerHTML}
    <script>
      const draft = document.querySelector('textarea');
      const save = document.querySelector('button');
      draft.addEventListener('input', () => { save.disabled = !draft.value.trim(); });
      save.addEventListener('click', () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([draft.value], {type:'text/plain;charset=utf-8'}));
        link.download = 'Noctalia.txt';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape') parent.postMessage('noctalia:close-writer', '*');
      });
    </script></html>`;
}

// Use the landing bundle's own asset version. No illustrations, fonts or
// renderer are fetched until someone opens the journal or chooses the story.
async function loadFirstStar() {
  const url = new URL('../first-star.json', import.meta.url);
  url.search = new URL(import.meta.url).search;
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout?.(12000) });
  if (!response.ok) throw new Error('Unavailable journal');
  const { html } = await response.json();
  if (!html?.startsWith('<!doctype html>')) throw new Error('Invalid journal');
  return html;
}

function localize(html, words, mode) {
  const values = { ...JSON.parse(words), words, mode, lang: document.documentElement.lang };
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return html.replace(/{{(\w+)}}/g, (_, key) => values[key].replace(/[&<>"]/g, c => entities[c]));
}

export function initDreamWriter() {
  const button = document.querySelector('.oh-dream-write');
  const play = document.querySelector('.oh-dream-play');
  const dialog = document.querySelector('.oh-writer');
  if (!button || !dialog?.showModal) return;
  const frame = dialog.querySelector('iframe');
  const close = dialog.querySelector('.oh-writer-close');
  const viewport = window.visualViewport;
  let opener;
  let pending;
  let revision = 0;
  const post = action => frame.contentWindow?.postMessage('noctalia:' + action, '*');
  const fit = () => {
    if (!viewport || viewport.scale !== 1) return;
    dialog.style.setProperty('--sheet-height', viewport.height + 'px');
    dialog.style.setProperty('--sheet-top', viewport.offsetTop + 'px');
  };
  const sync = () => {
    document.documentElement.classList.toggle('oh-writing', dialog.open);
    document.dispatchEvent(new Event('dream-dialog-change'));
  };
  async function show(trigger) {
    const id = ++revision;
    opener = trigger;
    const mode = trigger === play ? 'story' : 'personal';
    const title = trigger.textContent.trim();
    dialog.removeAttribute('aria-labelledby');
    dialog.setAttribute('aria-label', title);
    frame.title = title;
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    dialog.showModal();
    sync();
    // Never replace a live sheet. The draft stays inside its opaque origin.
    if (frame.hasAttribute('srcdoc')) {
      post(mode);
      frame.focus();
      return;
    }

    dialog.setAttribute('aria-busy', 'true');
    try {
      pending ??= loadFirstStar();
      const html = await pending;
      if (id !== revision || !dialog.open) return;
      pending = null;
      dialog.classList.add('is-immersive');
      frame.srcdoc = localize(html, dialog.dataset.firstStar, mode);
    } catch {
      pending = null;
      if (id !== revision || !dialog.open) return;
      // The basic writing sheet works even if the scene can't be downloaded.
      dialog.classList.remove('is-immersive');
      frame.srcdoc = sheetMarkup(dialog.querySelector('template'));
      if (play) play.hidden = true;
    } finally {
      if (id === revision) dialog.removeAttribute('aria-busy');
    }
    frame.focus();
  }
  play?.addEventListener('click', () => show(play));
  button.addEventListener('click', () => show(button));
  window.addEventListener('message', event => {
    if (dialog.open && event.source === frame.contentWindow && event.data === 'noctalia:close-writer') dialog.close();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    revision++;
    dialog.removeAttribute('aria-busy');
    post('suspend');
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    sync();
    (opener?.hidden ? button : opener)?.focus({ preventScroll: true });
  });
  if (play) play.hidden = false;
  button.hidden = false;
}
