// Website-wide search, kept local to the browser; no queries are transmitted.
const normalize = value => String(value ?? '').toLocaleLowerCase('de-DE')
  .replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const css = new URL('./site-search.css', import.meta.url).href;
if (!document.querySelector('link[data-site-search]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = css; link.dataset.siteSearch = '';
  document.head.append(link);
}

const flatten = value => {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(flatten).join(' ');
  return '';
};

function productEntries(products) {
  return products.map(p => ({
    kind: 'product', label: p.name, detail: [p.dimensions, p.description].filter(Boolean).join(' · '),
    text: [p.name, p.category, p.description, p.detail, p.dimensions, p.price,
      Number.isFinite(p.price) ? new Intl.NumberFormat('de-DE', {style:'currency', currency:'EUR'}).format(p.price) : '',
      ...Object.values(p.placements || {}).map(flatten)].map(flatten).join(' '),
    image: p.image, id: p.id,
  }));
}

function legalSections(html, source, title) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const article = doc.querySelector('article.legal') || doc.querySelector('main');
  if (!article) throw new Error('Seiteninhalt fehlt');
  const headings = [...article.querySelectorAll('h1,h2,h3')];
  const entries = [];
  for (const heading of headings) {
    const label = heading.textContent.trim();
    if (!label) continue;
    let node = heading.nextElementSibling, section = '';
    while (node && !/^H[123]$/.test(node.tagName)) {
      section += ' ' + node.textContent.replace(/\s+/g, ' ').trim();
      node = node.nextElementSibling;
    }
    const anchor = heading.id ? '#' + encodeURIComponent(heading.id) : '#:~:text=' + encodeURIComponent(label);
    entries.push({kind: 'page', label: label === title ? title : `${title}: ${label}`,
      detail: section.trim() || title, text: `${title} ${label} ${section}`, href: source + anchor});
  }
  return entries;
}

async function loadLegal(source, title) {
  const response = await fetch(source, {cache: 'no-store'});
  if (!response.ok) throw new Error('Seite nicht erreichbar');
  return legalSections(await response.text(), source, title);
}

async function loadSheetIndex() {
  const source = new URL('./search-pdf-index.json?v=20261126', import.meta.url);
  const response = await fetch(source, {cache: 'no-store'});
  if (!response.ok) throw new Error('Infoblätter nicht erreichbar');
  return response.json();
}

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

/** Mount inside the existing accessible modal. Inputs never leave this browser. */
export function mountSiteSearch({container, products, sheets, choose, goToIntro, showContact, initialQuery = ''}) {
  const input = container.querySelector('#search-input');
  const count = container.querySelector('#search-count');
  const results = container.querySelector('#search-results');
  const state = {query: initialQuery, extra: [], pending: 3, errors: 0};
  const fixed = productEntries(products);
  const intro = document.querySelector('#intro');
  const title = document.querySelector('#scene-heading');
  fixed.push({kind:'intro', label:'Schranklädchen', detail:'Schön, dass du da bist.',
    text: [title?.textContent, intro?.textContent].filter(Boolean).join(' ')});
  fixed.push({kind:'contact', label:'Kontakt', detail:'Schreib uns eine Nachricht.', text:'Kontakt Nachricht Kontaktformular E-Mail Frage Feedback'});
  sheets.forEach(sheet => fixed.push({kind:'sheet', label:sheet.name, id:sheet.id,
    detail:'Infoblatt', text:[sheet.name, sheet.category, ...sheet.links.map(link => link.label)].join(' ')}));
  input.value = initialQuery;

  function update() {
    if (!input.isConnected) return;
    state.query = input.value;
    const query = normalize(state.query);
    const terms = query.split(' ').filter(Boolean);
    const all = fixed.concat(state.extra);
    const matches = terms.length ? all.filter(entry => {
      const haystack = normalize(`${entry.label} ${entry.text}`);
      return terms.every(term => haystack.includes(term));
    }) : fixed.filter(entry => entry.kind === 'product');
    count.textContent = query ? `${matches.length} ${matches.length === 1 ? 'Ergebnis' : 'Ergebnisse'}${state.pending ? ' · Weitere Inhalte werden geladen …' : ''}` : 'Suche in Produkten, Informationen und Rechtlichem.';
    if (state.errors && !state.pending) count.textContent += ' Einige Inhalte konnten nicht geladen werden.';
    results.replaceChildren();
    if (!matches.length && query && !state.pending) {
      results.append(node('p', '', 'Keine passenden Inhalte gefunden. Versuche einen anderen Suchbegriff.'));
      return;
    }
    const list = node('ul', 'site-search-list');
    matches.forEach(entry => {
      const item = node('li', 'site-search-item');
      const target = node(entry.href ? 'a' : 'button', 'search-result site-search-result');
      if (entry.href) target.href = entry.href;
      else target.type = 'button';
      if (entry.image) {
        const image = node('img', '');
        image.src = entry.image; image.alt = ''; image.loading = 'lazy'; image.width = 54; image.height = 62;
        target.append(image);
      }
      const label = node('span', '', entry.label);
      const sub = node('small', '', entry.kind === 'product' ? entry.detail : entry.detail.slice(0, 180));
      label.append(sub); target.append(label, node('span', 'site-search-arrow', '↗'));
      if (!entry.href) target.addEventListener('click', () => {
        if (entry.kind === 'product' || entry.kind === 'sheet') choose(entry.id);
        else if (entry.kind === 'intro') goToIntro();
        else if (entry.kind === 'contact') showContact();
      });
      item.append(target); list.append(item);
    });
    results.append(list);
  }

  input.addEventListener('input', update);
  const jobs = [
    loadLegal('./impressum.html', 'Impressum'),
    loadLegal('./datenschutz.html', 'Datenschutz'),
    (async () => {
      const index = await loadSheetIndex();
      sheets.forEach(sheet => {
        const item = fixed.find(entry => entry.kind === 'sheet' && entry.id === sheet.id);
        if (item && typeof index[sheet.id] === 'string') item.text += ' ' + index[sheet.id];
      });
      return [];
    })(),
  ];
  for (const job of jobs) job.then(entries => {state.extra.push(...entries);})
    .catch(() => {state.errors++;}).finally(() => {state.pending--; update();});
  update();
  return state;
}
