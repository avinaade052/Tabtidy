(() => {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    button, output { position: fixed; right: 16px; z-index: 2147483647; font-family: system-ui, sans-serif; }
    button { bottom: 96px; width: 52px; height: 52px; border-radius: 50%; border: 2px solid #fff;
      background: #1d4ed8; color: #fff; font-size: 28px; cursor: pointer; touch-action: none;
      box-shadow: 0 4px 14px rgba(0,0,0,.3); }
    button.over { transform: scale(1.3); background: #047857; }
    output { top: 16px; background: #111827; color: #fff; padding: 8px 14px; border-radius: 8px; font-size: 14px; }
    output:empty { display: none; }
  </style>
  <button title="Save this page, or drop a link here" aria-label="Save to TabTidy">+</button><output></output>`;
  document.documentElement.append(host);

  const btn = root.querySelector('button');
  const out = root.querySelector('output');
  let timer, start, moved = false;

  const show = text => {
    out.textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => (out.textContent = ''), 4000);
  };
  const save = async (url, title) => {
    show('Saving…');
    try { show(await chrome.runtime.sendMessage({ url, title })); }
    catch { show('Reload this page and try again'); }
  };

  btn.addEventListener('pointerdown', e => {
    start = [e.clientX, e.clientY];
    moved = false;
    btn.setPointerCapture(e.pointerId);
  });
  btn.addEventListener('pointermove', e => {
    if (!start) return;
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) moved = true;
    if (!moved) return;
    Object.assign(btn.style, { left: `${e.clientX - 26}px`, top: `${e.clientY - 26}px`, right: 'auto', bottom: 'auto' });
  });
  btn.addEventListener('pointerup', () => (start = null));
  btn.addEventListener('pointercancel', () => (start = null));
  btn.addEventListener('click', () => { if (!moved) save(location.href, document.title); moved = false; });

  btn.addEventListener('dragover', e => { e.preventDefault(); btn.classList.add('over'); });
  btn.addEventListener('dragleave', () => btn.classList.remove('over'));
  btn.addEventListener('drop', e => {
    e.preventDefault();
    btn.classList.remove('over');
    const list = e.dataTransfer.getData('text/uri-list').split(/\r?\n/);
    const url = (list.find(l => l && l[0] !== '#') || e.dataTransfer.getData('text/plain')).trim();
    save(url, url);
  });

  chrome.runtime.onMessage.addListener(m => { if (m.toast) show(m.toast); });
})();
