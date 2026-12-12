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

export function initDreamWriter() {
  const button = document.querySelector('.oh-dream-write');
  const dialog = document.querySelector('.oh-writer');
  if (!button || !dialog?.showModal) return;
  const frame = dialog.querySelector('iframe');
  // A phone keyboard can shrink the visible viewport without changing dvh.
  const viewport = window.visualViewport;
  const fit = () => {
    if (!viewport || viewport.scale !== 1) return;
    dialog.style.setProperty('--sheet-height', viewport.height + 'px');
    dialog.style.setProperty('--sheet-top', viewport.offsetTop + 'px');
  };
  const sync = () => {
    document.documentElement.classList.toggle('oh-writing', dialog.open);
    document.dispatchEvent(new Event('dream-dialog-change'));
  };
  button.addEventListener('click', () => {
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    dialog.showModal();
    sync();
    // Keep the frame mounted between visits, without persisting the text.
    if (!frame.srcdoc) frame.srcdoc = sheetMarkup(dialog.querySelector('template'));
    frame.focus();
  });
  window.addEventListener('message', event => {
    if (dialog.open && event.source === frame.contentWindow && event.data === 'noctalia:close-writer') dialog.close();
  });
  dialog.querySelector('.oh-writer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    sync();
    button.focus({ preventScroll: true });
  });
  button.hidden = false;
}
