const candidates = [
  { id: 'current', title: 'A · Current', note: 'scrim 0.95 · blur 6px' },
  { id: 'transparent', title: 'B · Transparent Shell', note: 'shell 0.66/0.70 · local content pads' },
  { id: 'layered', title: 'C · Layered Moon Glass', note: 'shell 0.48/0.56 · safe content layer · silver-blue rim' },
];

const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const navItems = [
  ['Home', 'M12 3 3 11h2v9h5v-6h4v6h5v-9Z'],
  ['Music', 'M9 18V6l10-2v12M9 9l10-2M6 20c2 0 3-1 3-2s-1-2-3-2-3 1-3 2 1 2 3 2Zm10-2c2 0 3-1 3-2s-1-2-3-2-3 1-3 2 1 2 3 2Z'],
  ['Calendar', 'M5 4v3m14-3v3M4 9h16M5 6h14v14H5Z'],
  ['收合', 'm7 10 5 5 5-5'],
];

document.querySelector('.comparison').innerHTML = candidates.map(({ id, title, note }) => `
  <article class="candidate" data-scheme="${id}">
    <div class="candidate-heading"><h2>${title}</h2><p>${note}</p></div>
    <div class="stage">
      <div class="wallpaper-detail" aria-hidden="true"><span>RUNE</span><i></i><b></b></div>
      <nav class="dock" aria-label="${title} navigation">
        <div class="glass-shell" aria-hidden="true"><span class="rim"></span></div>
        <div class="dock-content">
          ${navItems.slice(0, 2).map(([label, path]) => `<button type="button" class="nav-item">${icon(path)}<span>${label}</span></button>`).join('')}
          <button type="button" class="rune-orb" aria-label="Chat"><span>☾</span></button>
          ${navItems.slice(2).map(([label, path]) => `<button type="button" class="nav-item">${icon(path)}<span>${label}</span></button>`).join('')}
        </div>
      </nav>
      <button type="button" class="reveal" aria-label="展開導覽列">
        <span class="glass-shell" aria-hidden="true"><span class="rim"></span></span>
        ${icon('m7 14 5-5 5 5')}
      </button>
    </div>
  </article>
`).join('');

for (const button of document.querySelectorAll('[data-set-theme]')) button.addEventListener('click', () => {
  document.documentElement.dataset.theme = button.dataset.setTheme;
});
for (const button of document.querySelectorAll('[data-set-state]')) button.addEventListener('click', () => {
  document.body.dataset.state = button.dataset.setState;
});
for (const button of document.querySelectorAll('.dock button, .reveal')) button.addEventListener('click', () => {
  const output = document.querySelector('header p');
  output.dataset.activations = String(Number(output.dataset.activations || 0) + 1);
});

