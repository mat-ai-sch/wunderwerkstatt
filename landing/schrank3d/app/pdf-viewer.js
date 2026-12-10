const stylesheet = new URL('./pdf-viewer.css', import.meta.url);
const library = new URL('../vendor/pdfjs/legacy-pdf.min.mjs', import.meta.url);
const worker = new URL('../vendor/pdfjs/legacy-pdf.worker.min.mjs', import.meta.url);
const imageDecoders = new URL('../vendor/pdfjs/wasm/', import.meta.url);
const zoomSteps = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
let libraryPromise;

function loadLibrary() {
  libraryPromise ??= import(library.href).then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = worker.href;
    return pdf;
  });
  return libraryPromise;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function control(text, label, action) {
  const button = element('button', 'pdf-viewer__control', text);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.disabled = true;
  button.addEventListener('click', action);
  return button;
}

function addLinks(page, annotations, viewport) {
  const [a, b, c, d, e, f] = viewport.transform;
  for (const annotation of annotations) {
    if (annotation.subtype !== 'Link' || !annotation.url || annotation.rect?.length !== 4) continue;
    const url = new URL(annotation.url, document.baseURI);
    if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) continue;
    const [left, bottom, right, top] = annotation.rect;
    const x1 = a * left + c * bottom + e, y1 = b * left + d * bottom + f;
    const x2 = a * right + c * top + e, y2 = b * right + d * top + f;
    const link = element('a', 'pdf-viewer__page-link');
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const label = annotation.titleObj?.str || url.hostname || url.pathname;
    link.setAttribute('aria-label', label);
    link.title = label;
    Object.assign(link.style, {
      left: `${Math.min(x1, x2)}px`, top: `${Math.min(y1, y2)}px`,
      width: `${Math.abs(x2 - x1)}px`, height: `${Math.abs(y2 - y1)}px`,
    });
    page.append(link);
  }
}

/** Mount a same-origin PDF and return an idempotent cleanup function. */
export function mountPdfViewer(host, url) {
  const source = new URL(url, document.baseURI);
  if (!document.querySelector('link[data-pdf-viewer]')) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = stylesheet.href;
    style.dataset.pdfViewer = '';
    document.head.append(style);
  }

  const root = element('section', 'pdf-viewer');
  root.setAttribute('aria-label', 'PDF-Ansicht');
  root.setAttribute('aria-busy', 'true');
  const toolbar = element('div', 'pdf-viewer__toolbar');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'PDF-Steuerung');
  const zoomTools = element('div', 'pdf-viewer__zoom');
  const zoomOut = control('−', 'Verkleinern', () => setZoom(zoomIndex - 1));
  const reset = control('100 %', 'Seite einpassen', () => setZoom(0));
  const zoomIn = control('+', 'Vergrößern', () => setZoom(zoomIndex + 1));
  zoomTools.append(zoomOut, reset, zoomIn);
  const open = element('a', 'pdf-viewer__original', 'Original öffnen ↗');
  open.href = source.href;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.setAttribute('aria-label', 'Original-PDF in neuem Tab öffnen');
  if (source.origin !== location.origin) open.hidden = true;
  toolbar.append(zoomTools, open);

  const status = element('p', 'pdf-viewer__status', 'PDF wird geladen …');
  status.setAttribute('role', 'status');
  const viewport = element('div', 'pdf-viewer__viewport');
  viewport.hidden = true;
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'PDF-Seiten');
  const pagesHost = element('div', 'pdf-viewer__pages');
  viewport.append(pagesHost);
  root.append(toolbar, status, viewport);
  host.replaceChildren(root);

  let zoomIndex = 0;
  let pages = [];
  let pdf;
  let loadingTask;
  let currentPaint = [];
  let frame = 0;
  let revision = 0;
  let dimensions = '';
  let disposed = false;

  function setZoom(index) {
    if (index < 0 || index >= zoomSteps.length || index === zoomIndex) return;
    zoomIndex = index;
    refreshControls();
    schedulePaint();
  }

  function refreshControls() {
    const percentage = `${Math.round(zoomSteps[zoomIndex] * 100)} %`;
    zoomOut.disabled = !pages.length || zoomIndex === 0;
    zoomIn.disabled = !pages.length || zoomIndex === zoomSteps.length - 1;
    reset.disabled = !pages.length;
    reset.textContent = percentage;
    reset.setAttribute('aria-label', `Seite einpassen (aktuell ${percentage})`);
  }

  function error() {
    if (disposed) return;
    pages = [];
    refreshControls();
    viewport.hidden = true;
    status.hidden = false;
    status.textContent = 'Das PDF konnte hier nicht geladen werden.';
    root.setAttribute('aria-busy', 'false');
  }

  function cancelPaint() {
    for (const { render, text } of currentPaint) {
      render.cancel();
      text?.cancel();
    }
    currentPaint = [];
  }

  function schedulePaint() {
    if (!pages.length || disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void paint();
    });
  }

  async function paint() {
    const width = viewport.clientWidth - 16;
    const height = viewport.clientHeight - 16;
    const key = `${width},${height},${zoomIndex}`;
    if (width <= 0 || height <= 0 || dimensions === key) return;
    dimensions = key;
    const thisRevision = ++revision;
    cancelPaint();
    const x = (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth;
    const y = (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight;

    try {
      const rendered = await Promise.all(pages.map(async (entry, index) => {
        const { page, size } = entry;
        const fit = Math.min(width / size.width, height / size.height);
        const view = page.getViewport({ scale: fit * zoomSteps[zoomIndex] });
        const density = Math.min(devicePixelRatio || 1, 2, Math.sqrt(10_000_000 / (view.width * view.height)));
        const sheet = element('div', 'pdf-viewer__page');
        sheet.setAttribute('role', 'group');
        sheet.setAttribute('aria-label', `Seite ${index + 1} von ${pages.length}`);
        sheet.style.width = `${view.width}px`;
        sheet.style.height = `${view.height}px`;
        sheet.style.setProperty('--total-scale-factor', String(view.scale * view.userUnit));
        const canvas = element('canvas', 'pdf-viewer__canvas');
        canvas.width = Math.ceil(view.width * density);
        canvas.height = Math.ceil(view.height * density);
        const textHost = element('div', 'pdf-viewer__text textLayer');
        const render = page.render({ canvas, viewport: view, transform: [density, 0, 0, density, 0, 0] });
        const job = { render, text: null };
        currentPaint.push(job);
        // Parse selectable text and link placements alongside the page bitmap, then reuse them at other zoom levels.
        entry.metadata ??= Promise.all([page.getTextContent(), page.getAnnotations({ intent: 'display' })]);
        const textPaint = entry.metadata.then(async ([textContent, annotations]) => {
          if (thisRevision !== revision || disposed) return null;
          const text = new pdf.TextLayer({ textContentSource: textContent, container: textHost, viewport: view });
          job.text = text;
          await text.render();
          return { text, annotations };
        });
        const [, details] = await Promise.all([render.promise, textPaint]);
        if (!details) return sheet;
        const { text, annotations } = details;
        if (text.textDivs.length) {
          canvas.setAttribute('aria-hidden', 'true');
        } else {
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `Originalseite ${index + 1}`);
        }
        sheet.append(canvas, textHost);
        addLinks(sheet, annotations, view);
        return sheet;
      }));

      if (thisRevision !== revision || disposed) return;
      currentPaint = [];
      pagesHost.replaceChildren(...rendered);
      viewport.scrollLeft = x * viewport.scrollWidth - viewport.clientWidth / 2;
      viewport.scrollTop = y * viewport.scrollHeight - viewport.clientHeight / 2;
      status.hidden = true;
      root.setAttribute('aria-busy', 'false');
    } catch {
      if (thisRevision === revision) {
        cancelPaint();
        error();
      }
    }
  }

  const resize = new ResizeObserver(schedulePaint);
  resize.observe(viewport);

  async function start() {
    try {
      if (source.origin !== location.origin) throw new Error('PDF origin mismatch');
      pdf = await loadLibrary();
      if (disposed) return;
      loadingTask = pdf.getDocument({ url: source.href, docBaseUrl: source.href, enableXfa: false, wasmUrl: imageDecoders.href });
      const documentPdf = await loadingTask.promise;
      const opened = await Promise.all(Array.from({ length: documentPdf.numPages }, async (_, index) => {
        const page = await documentPdf.getPage(index + 1);
        return { page, size: page.getViewport({ scale: 1 }) };
      }));
      if (disposed) return;
      pages = opened;
      viewport.hidden = false;
      refreshControls();
      schedulePaint();
    } catch {
      error();
    }
  }

  void start();

  return function dispose() {
    if (disposed) return;
    disposed = true;
    ++revision;
    resize.disconnect();
    cancelAnimationFrame(frame);
    cancelPaint();
    if (loadingTask) void loadingTask.destroy().catch(() => {});
    root.remove();
  };
}
