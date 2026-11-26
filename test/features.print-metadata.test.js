/* Postcard Frame — send to printer, photo metadata, new layouts, screen fit.
   Run: node test/features.print-metadata.test.js   (needs the playwright package) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const FIXTURE = path.join(__dirname, 'fixtures', 'meta-portrait.jpg');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
const results = [];
const ok = (n, p, x = '') => { results.push({ n, p }); console.log((p ? 'PASS' : 'FAIL') + '  ' + n + (x ? '  — ' + x : '')); };
const hasIdentify = (() => { try { execFileSync('identify', ['-version']); return true; } catch { return false; } })();
const identify = (file, fmt) => execFileSync('identify', ['-format', fmt, file]).toString();

/* records what would have gone to the printer instead of opening the dialog */
const PRINT_SPY = `
  window.__prints = [];
  window.print = () => {
    const root = document.querySelector('.print-root');
    const st = document.getElementById('printPageStyle');
    window.__prints.push({
      css: st ? st.textContent : '',
      pages: [...root.querySelectorAll('.print-page')].map(pg => {
        const im = pg.querySelector('img');
        return { pw: pg.style.width, ph: pg.style.height, w: parseFloat(im.style.width), h: parseFloat(im.style.height),
                 x: parseFloat(im.style.left || '0'), y: parseFloat(im.style.top || '0'), nw: im.naturalWidth, nh: im.naturalHeight, src: im.src.slice(0, 5) };
      }),
    });
  };`;

(async () => {
  await new Promise(r => server.listen(8897, r));
  const URL = 'http://localhost:8897/index.html';
  const b = await chromium.launch({ args: ['--no-sandbox'] });

  /* ───────────── desktop: branding, metadata, printing ───────────── */
  const ctx = await b.newContext({ viewport: { width: 1512, height: 860 }, acceptDownloads: true });
  await ctx.addInitScript(PRINT_SPY);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(URL); await page.waitForTimeout(600);

  /* branding */
  const brand = await page.evaluate(async () => ({
    title: document.title, word: document.querySelector('.brand-word').textContent,
    manifest: (await (await fetch('manifest.json')).json()).name,
    credit: [...document.querySelectorAll('a[href="https://storitellah.com"]')].map(a => a.textContent.trim()),
    kofi: [...document.querySelectorAll('a[href="https://ko-fi.com/kiberastories"]')].map(a => !!a.querySelector('img[src$="ko-fi.webp"]')),
    install: !!document.querySelector('[data-install-app] button'),
  }));
  ok('Renamed to Postcard Frame (title, header, manifest)', /^Postcard Frame/.test(brand.title) && brand.word === 'Postcard Frame' && brand.manifest === 'Postcard Frame', JSON.stringify([brand.title, brand.word, brand.manifest]));
  ok('Credit reads "Made by Brian Otieno (storitellah.com)" and links to storitellah.com', brand.credit.includes('Brian Otieno (storitellah.com)'), brand.credit.join(' | '));
  ok('Ko-fi link with the Ko-fi logo', brand.kofi.length >= 2 && brand.kofi.every(Boolean), JSON.stringify(brand.kofi));
  ok('Install app button present', brand.install);

  /* import a photo that carries Exif (incl. GPS, Orientation 6), XMP and IPTC */
  await page.setInputFiles('#fileInput', FIXTURE);
  await page.waitForFunction(() => window.PostcardPress && PostcardPress.state.cards.length === 1, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const imp = await page.evaluate(() => {
    const S = PostcardPress, card = S.state.cards[0], im = S.imageStore.get(card.imageId);
    return { w: im.w, h: im.h, meta: im.meta ? Object.keys(im.meta).sort() : [], camera: card.meta.camera };
  });
  ok('Import keeps the original Exif, XMP and IPTC blocks', imp.meta.join() === 'exif,iptc,xmp', imp.meta.join());
  ok('Rotated photo is upright after import (600 × 900)', imp.w === 600 && imp.h === 900, `${imp.w}×${imp.h}`);

  /* JPEG export carries the metadata, corrected for the new pixels */
  const jpg = await page.evaluate(async () => {
    const S = PostcardPress, card = S.state.cards[0];
    const c = S.renderCardSide(card, 'front', 300, { bleed: true, export: true });
    const bytes = await S.canvasToBytes(c, 'jpg', S.cardPhotoMeta(card));
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const e = await exifr.parse(blob, { gps: true });
    const latin = new TextDecoder('latin1').decode(bytes);
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { w: c.width, h: c.height, make: e && e.Make, model: e && e.Model, date: e && String(e.DateTimeOriginal), lens: e && e.LensModel,
             lat: e && e.latitude, lon: e && e.longitude, orient: e && e.Orientation, px: e && e.ExifImageWidth, py: e && e.ExifImageHeight,
             artist: e && e.Artist, copyright: e && e.Copyright,
             xmpCreator: latin.includes('<rdf:li>Brian Otieno</rdf:li>'), xmpOrient: /tiff:Orientation="1"/.test(latin), xmpPx: latin.includes(`exif:PixelXDimension="${c.width}"`),
             iptc: latin.includes('Photoshop 3.0') && latin.includes('Brian Otieno'), b64: btoa(s) };
  });
  ok('JPG export keeps camera, lens and date', jpg.make === 'FUJIFILM' && jpg.model === 'X-T5' && /2026/.test(jpg.date) && /XF16-80/.test(jpg.lens || ''), JSON.stringify([jpg.make, jpg.model, jpg.date, jpg.lens]));
  ok('JPG export keeps GPS location', Math.abs(jpg.lat + 1.2917) < 0.01 && Math.abs(jpg.lon - 36.7833) < 0.01, `${jpg.lat}, ${jpg.lon}`);
  ok('JPG export keeps artist and copyright', jpg.artist === 'Brian Otieno' && /Brian Otieno/.test(jpg.copyright || ''), `${jpg.artist} / ${jpg.copyright}`);
  ok('Orientation reset to 1 so viewers do not rotate it again', jpg.orient === 1 || jpg.orient === 'Horizontal (normal)', String(jpg.orient));
  ok('Exif pixel size updated to the exported image', jpg.px === jpg.w && jpg.py === jpg.h, `${jpg.px}×${jpg.py} vs ${jpg.w}×${jpg.h}`);
  ok('XMP kept (creator), its orientation and size updated', jpg.xmpCreator && jpg.xmpOrient && jpg.xmpPx);
  ok('IPTC kept (by-line)', jpg.iptc);
  if (hasIdentify) {
    const tmp = path.join(os.tmpdir(), 'pf-meta-check.jpg');
    fs.writeFileSync(tmp, Buffer.from(jpg.b64, 'base64'));
    const out = identify(tmp, '%[EXIF:Make]|%[EXIF:Model]|%[orientation]|%[EXIF:GPSLatitudeRef]|%[EXIF:DateTimeOriginal]|%[resolution.x]');
    ok('ImageMagick reads the exported metadata independently', /^FUJIFILM\|X-T5\|TopLeft\|S\|2026:03:14 17:42:09\|300/.test(out), out);
    const prof = execFileSync('identify', ['-verbose', tmp]).toString();
    ok('ImageMagick sees Exif, XMP and IPTC profiles', /Profile-exif/.test(prof) && /Profile-xmp/.test(prof) && /Profile-iptc/.test(prof));
  }

  /* PNG export: eXIf + XMP chunks */
  const png = await page.evaluate(async () => {
    const S = PostcardPress, card = S.state.cards[0];
    const c = S.renderCardSide(card, 'front', 120, { export: true });
    const b = await S.canvasToBytes(c, 'png', S.cardPhotoMeta(card));
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const types = []; let i = 8, exifOrient = null;
    while (i + 12 <= b.length) {
      const len = dv.getUint32(i), t = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      types.push(t);
      if (t === 'eXIf') { const tiff = new DataView(b.buffer, b.byteOffset + i + 8, len); const le = b[i + 8] === 0x49;
        const ifd = tiff.getUint32(4, le), n = tiff.getUint16(ifd, le);
        for (let k = 0; k < n; k++) { const o = ifd + 2 + k * 12; if (tiff.getUint16(o, le) === 0x0112) exifOrient = tiff.getUint16(o + 8, le); } }
      if (t === 'IEND') break; i += 12 + len;
    }
    const e = await exifr.parse(new Blob([b], { type: 'image/png' })).catch(() => null);
    return { types, exifOrient, make: e && e.Make };
  });
  ok('PNG export carries eXIf and XMP before the image data', png.types.indexOf('eXIf') > 0 && png.types.indexOf('iTXt') > 0 && png.types.indexOf('eXIf') < png.types.indexOf('IDAT'), png.types.join(','));
  ok('PNG Exif orientation is 1', png.exifOrient === 1, String(png.exifOrient));

  /* PDF export: the embedded card images keep the Exif */
  const pdf = await page.evaluate(async () => {
    const S = PostcardPress;
    const blob = await S.buildCardsPdf(S.state.cards, ['front'], { bleed: true, marks: false });
    const t = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    return { exif: t.includes('Exif\0\0') && t.includes('FUJIFILM'), xmp: t.includes('Brian Otieno') };
  });
  ok('PDF export keeps the photo metadata in the card image', pdf.exif && pdf.xmp);

  /* the real Download button, through the export dialog */
  await page.click('#btnExportOpen');
  await page.click('[data-expformat="jpg"]');
  await page.selectOption('#expScope', 'current'); await page.selectOption('#expSides', 'front');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  const dlPath = await dl.path();
  const dlBytes = fs.readFileSync(dlPath);
  ok('Downloaded JPG from the Export dialog has the camera metadata', dlBytes.includes(Buffer.from('FUJIFILM')) && dlBytes.includes(Buffer.from('Exif\0\0')), dl.suggestedFilename());
  await page.uncheck('#expMeta');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  const dl2Bytes = fs.readFileSync(await dl2.path());
  ok('Unticking "Keep photo metadata" leaves it out', !dl2Bytes.includes(Buffer.from('FUJIFILM')));
  await page.check('#expMeta');
  await page.click('#dlgExport [data-close]');

  /* metadata survives a project file and the browser autosave */
  const rt = await page.evaluate(async () => {
    const S = PostcardPress;
    const j = JSON.stringify(S.serializeProject());
    await S.loadProjectData(JSON.parse(j));
    const im = S.imageStore.get(S.state.cards[0].imageId);
    return !!(im.meta && im.meta.exif && im.meta.xmp && im.meta.iptc);
  });
  ok('.postcard project round-trip keeps the metadata', rt);
  await page.waitForTimeout(1600);
  await page.reload(); await page.waitForTimeout(400);
  await page.waitForFunction(() => window.PostcardPress && PostcardPress.state.cards.length === 1, null, { timeout: 15000 });
  const auto = await page.evaluate(() => { const im = PostcardPress.imageStore.get(PostcardPress.state.cards[0].imageId); return !!(im && im.meta && im.meta.exif); });
  ok('Autosave restore keeps the metadata', auto);

  /* ───────────── printing ───────────── */
  await page.evaluate(() => { localStorage.removeItem('postcard-press-printer'); });
  await page.click('#btnPrintOpen'); await page.waitForTimeout(200);
  const dlg = await page.evaluate(() => { const r = document.getElementById('dlgPrint').getBoundingClientRect(); return { open: document.getElementById('dlgPrint').open, h: r.height, vh: innerHeight, n: document.querySelectorAll('#prPrinter option').length }; });
  ok('Print button opens the printer dialog with setup presets', dlg.open && dlg.n >= 9, `${dlg.n} printers`);

  /* Canon SELPHY: postcard paper, borderless, 300 ppi, fronts then backs */
  await page.selectOption('#prPrinter', 'selphy');
  const sel = await page.evaluate(() => ({ paper: document.getElementById('prPaper').value, borderless: document.getElementById('prBorderless').checked, sum: document.getElementById('prSummary').textContent, go: document.getElementById('prGo').textContent, steps: document.querySelectorAll('#prSteps li').length }));
  ok('SELPHY preset sets postcard paper, borderless and setup steps', sel.paper === '100x148' && sel.borderless && sel.steps >= 3 && /300 ppi/.test(sel.sum), JSON.stringify(sel));
  ok('Two-run mode: button prints the fronts first', sel.go === 'Print the fronts', sel.go);
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 1, null, { timeout: 20000 });
  let pr = await page.evaluate(() => window.__prints[0]);
  const P1 = { w: 148 / 25.4, h: 100 / 25.4 };
  const pg1 = pr.pages[0];
  ok('SELPHY job: one front page, page size = postcard paper', pr.pages.length === 1 && /size: 5\.82\d*in 3\.93\d*in/.test(pr.css) && /margin: 0/.test(pr.css), pr.css);
  ok('Borderless: the card covers the whole sheet, bleed runs off', pg1.x <= 0.0001 && pg1.y <= 0.0001 && pg1.x + pg1.w >= P1.w - 0.001 && pg1.y + pg1.h >= P1.h - 0.001, JSON.stringify(pg1));
  ok('SELPHY page rendered at 300 ppi (1875 × 1275 px with bleed)', pg1.nw === 1875 && pg1.nh === 1275, `${pg1.nw}×${pg1.nh}`);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.waitForTimeout(150);
  const next = await page.evaluate(() => ({ go: document.getElementById('prGo').textContent, sum: document.getElementById('prSummary').textContent }));
  ok('After the fronts, the button prints the backs with reload instructions', next.go === 'Print the backs' && /back in the tray/.test(next.sum), next.go);
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 2, null, { timeout: 20000 });
  const back = await page.evaluate(() => window.__prints[1].pages.length);
  ok('Second run prints the back', back === 1);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  /* Epson: highest resolution is 720 ppi */
  await page.selectOption('#prPrinter', 'epson');
  await page.selectOption('#prSides', 'front');
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 3, null, { timeout: 20000 });
  pr = await page.evaluate(() => window.__prints[2]);
  ok('Epson job renders at 720 ppi (4500 × 3060 px)', pr.pages[0].nw === 4500 && pr.pages[0].nh === 3060, `${pr.pages[0].nw}×${pr.pages[0].nh}`);
  ok('4 × 6 in paper size sent to the print dialog', /size: 6in 4in/.test(pr.css), pr.css);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  /* copies */
  await page.fill('#prCopies', '3'); await page.press('#prCopies', 'Tab');
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 4, null, { timeout: 30000 });
  ok('Copies: 3 copies → 3 pages', (await page.evaluate(() => window.__prints[3].pages.length)) === 3);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.fill('#prCopies', '1'); await page.press('#prCopies', 'Tab');

  /* card on bigger paper prints at true size, centred */
  await page.selectOption('#prPaper', '5x7');
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 5, null, { timeout: 20000 });
  const tp = await page.evaluate(() => window.__prints[4].pages[0]);
  ok('4 × 6 card on 5 × 7 paper: true size, centred', Math.abs(tp.w - 6) < 0.01 && Math.abs(tp.h - 4) < 0.01 && Math.abs(tp.x - 0.5) < 0.01 && Math.abs(tp.y - 0.5) < 0.01, JSON.stringify(tp));
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  /* several per A4 sheet, two-sided */
  await page.click('#dlgPrint [data-close]');
  await page.evaluate(async () => { await PostcardPress.loadDemoProject(); });
  await page.waitForFunction(() => PostcardPress.state.cards.length >= 3, null, { timeout: 15000 });
  await page.click('#btnPrintOpen'); await page.waitForTimeout(150);
  await page.selectOption('#prPrinter', 'sheet-a4');
  await page.selectOption('#prScope', 'all'); await page.selectOption('#prSides', 'both');
  const sheetSum = await page.textContent('#prSummary');
  await page.click('#prGo');
  await page.waitForFunction(() => window.__prints.length === 6, null, { timeout: 60000 });
  pr = await page.evaluate(() => window.__prints[5]);
  const A4 = [210 / 25.4, 297 / 25.4];
  const nw = Math.max(pr.pages[0].nw, pr.pages[0].nh), nh = Math.min(pr.pages[0].nw, pr.pages[0].nh);
  ok('A4 sheets: 3 cards at 2 per sheet → 2 sheets, front and back (4 pages), page size A4', pr.pages.length === 4 && /size: (8\.26|8\.27|11\.69)/.test(pr.css), pr.css + ' · ' + sheetSum);
  ok('A4 sheet rendered at 600 ppi', Math.abs(nw - A4[1] * 600) < 2 && Math.abs(nh - A4[0] * 600) < 2, `${pr.pages[0].nw}×${pr.pages[0].nh}`);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.click('#prTest');
  await page.waitForFunction(() => window.__prints.length === 7, null, { timeout: 20000 });
  ok('Test page prints the two-sided alignment sheet', (await page.evaluate(() => window.__prints[6].pages.length)) === 2);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.click('#dlgPrint [data-close]');

  /* Ctrl+P opens the printer dialog instead of printing the editor */
  await page.keyboard.press('Control+p'); await page.waitForTimeout(150);
  ok('Ctrl+P opens the printer dialog', await page.evaluate(() => document.getElementById('dlgPrint').open));
  await page.click('#dlgPrint [data-close]');

  /* ───────────── layouts ───────────── */
  const tpl = await page.evaluate(() => {
    const S = PostcardPress, card = S.state.cards[0];
    const ids = ['circle-window', 'arch-window', 'ticket-stub', 'postmarked', 'kraft-frame', 'square-crop'];
    const sig = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0, nz = 0; for (let i = 0; i < d.length; i += 97) { h = (h * 31 + d[i]) >>> 0; if (d[i] < 250) nz++; } return [h, nz]; };
    const out = {};
    const orig = JSON.parse(JSON.stringify(card.front));
    for (const id of ids) {
      const f = JSON.parse(JSON.stringify(orig));
      const clone = { ...card, front: f };
      const p = S.FRONT_PRESETS.find(x => x.id === id);
      Object.assign(f, p.front, { style: p.front.style === 'gallery' ? id : p.front.style, layout: id, show: { ...p.front.show } });
      f.style = id; if (p.front.cropAspect) f.cropAspect = p.front.cropAspect;
      for (const orient of ['landscape', 'portrait']) {
        S.state.size.orient = orient;
        out[id + ':' + orient] = sig(S.renderCardSide(clone, 'front', 60, { export: true }));
      }
    }
    S.state.size.orient = 'landscape';
    const backs = {};
    for (const id of ['photo-details', 'studio-card', 'seasons-greetings', 'long-letter']) {
      const p = S.BACK_PRESETS.find(x => x.id === id);
      const clone = { ...card, back: JSON.parse(JSON.stringify(card.back)) };
      clone.back.layout = id; clone.back.elements = p.elements.map(e => ({ id: Math.random().toString(36).slice(2), visible: true, ...e }));
      backs[id] = sig(S.renderCardSide(clone, 'back', 60, { export: true }));
    }
    return { out, backs };
  });
  const fr = Object.values(tpl.out);
  ok('6 new front layouts render in landscape and portrait', fr.length === 12 && fr.every(v => v[1] > 50), Object.keys(tpl.out).length + ' renders');
  ok('New front layouts all look different', new Set(fr.map(v => v[0])).size === fr.length);
  ok('4 new back layouts render', Object.values(tpl.backs).every(v => v[1] > 20) && new Set(Object.values(tpl.backs).map(v => v[0])).size === 4, JSON.stringify(tpl.backs));
  await page.click('.rail-btn[data-panel="templates"]'); await page.waitForTimeout(500);
  await page.click('#tplGrid .tpl[data-id="ticket-stub"]'); await page.waitForTimeout(200);
  ok('Choosing a new layout from the gallery applies it', await page.evaluate(() => PostcardPress.state.cards[PostcardPress.state.sel].front.style === 'ticket-stub'));
  ok('No console errors (desktop)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();

  /* ───────────── no scrolling on common screens ───────────── */
  const SIZES = [['14-inch MacBook Pro', 1512, 860], ['27-inch iMac', 2560, 1300], ['13-inch MacBook Air', 1280, 712], ['1366 × 768 PC', 1366, 657], ['1440 × 900 PC', 1440, 790], ['1536 × 864 PC', 1536, 730], ['1920 × 1080 PC', 1920, 969], ['2560 × 1440 PC', 2560, 1291]];
  for (const [name, w, h] of SIZES) {
    const c2 = await b.newContext({ viewport: { width: w, height: h } });
    await c2.addInitScript(PRINT_SPY);
    const p2 = await c2.newPage();
    await p2.goto(URL); await p2.waitForTimeout(400);
    await p2.click('#btnEmptyDemo');
    await p2.waitForFunction(() => window.PostcardPress && PostcardPress.state.cards.length === 3, null, { timeout: 15000 });
    await p2.waitForTimeout(500);
    const over = [];
    const check = async (where) => {
      const r = await p2.evaluate(() => {
        const bad = [];
        if (document.documentElement.scrollHeight > innerHeight + 1) bad.push('page ' + document.documentElement.scrollHeight);
        for (const el of document.querySelectorAll('.dpanel.active, .insp-scroll, dialog[open]')) {
          if (!el.offsetParent && el.tagName !== 'DIALOG') continue;
          if (el.scrollHeight > el.clientHeight + 2) bad.push((el.id || el.className) + ' ' + el.clientHeight + '/' + el.scrollHeight);
        }
        return bad;
      });
      if (r.length) over.push(where + ': ' + r.join(', '));
    };
    for (const panel of ['templates', 'photos', 'add', 'setup']) {
      await p2.click(`.rail-btn[data-panel="${panel}"]`); await p2.waitForTimeout(250);
      if (panel === 'templates') { for (const s of ['#tplFront', '#tplBack']) { await p2.click(s); await p2.waitForTimeout(250); await check('layouts ' + s); } continue; }
      const tabs = p2.locator(`.dpanel[data-panel="${panel}"] .grp-tabs .seg-btn`);
      const n = await tabs.count();
      if (!n) await check(panel);
      for (let i = 0; i < n; i++) { await tabs.nth(i).click(); await p2.waitForTimeout(80); await check(panel + ' ' + await tabs.nth(i).textContent()); }
    }
    for (const side of ['front', 'back']) {
      await p2.click(`.insp-tab[data-page="${side}"]`); await p2.waitForTimeout(150);
      const tabs = p2.locator(`.insp-page[data-page="${side}"] .grp-tabs .seg-btn`);
      for (let i = 0; i < await tabs.count(); i++) { await tabs.nth(i).click(); await p2.waitForTimeout(80); await check('edit ' + side + ' ' + await tabs.nth(i).textContent()); }
    }
    for (const btn of ['#btnExportOpen', '#btnPrintOpen']) {
      await p2.click(btn); await p2.waitForTimeout(200); await check(btn);
      await p2.click('dialog[open] [data-close]'); await p2.waitForTimeout(100);
    }
    ok(`Fits without scrolling: ${name} (${w} × ${h})`, over.length === 0, over.slice(0, 3).join(' | '));
    await c2.close();
  }

  /* ───────────── phone ───────────── */
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const c3 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: IPHONE });
  await c3.addInitScript(PRINT_SPY + `
    window.__shared = null;
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = async (d) => { window.__shared = await Promise.all(d.files.map(async f => ({ name: f.name, type: f.type, size: f.size, exif: new TextDecoder('latin1').decode(new Uint8Array(await f.arrayBuffer())).includes('FUJIFILM'), ...(await createImageBitmap(f).then(bm => ({ w: bm.width, h: bm.height }))) }))); };`);
  const p3 = await c3.newPage();
  const perr = []; p3.on('pageerror', e => perr.push(String(e)));
  await p3.goto(URL); await p3.waitForTimeout(500);
  await p3.setInputFiles('#fileInput', FIXTURE);
  await p3.waitForFunction(() => window.PostcardPress && PostcardPress.state.cards.length === 1, null, { timeout: 15000 });
  const phoneFit = await p3.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok('Phone: page does not scroll in either direction', phoneFit.sh <= phoneFit.ih + 1 && phoneFit.sw <= phoneFit.iw + 1, JSON.stringify(phoneFit));
  await p3.click('#btnPrintOpen'); await p3.waitForTimeout(200);
  const pd = await p3.evaluate(() => { const r = document.getElementById('dlgPrint').getBoundingClientRect(); return { h: r.height, vh: innerHeight, l: r.left, rr: r.right, vw: innerWidth }; });
  ok('Phone: print dialog fits the screen', pd.h <= pd.vh && pd.l >= 0 && pd.rr <= pd.vw, JSON.stringify(pd));
  await p3.selectOption('#prPrinter', 'bluetooth');
  ok('Phone: Bluetooth pocket printers get "Share to printer app"', await p3.isVisible('#prShare'));
  await p3.click('#prShare');
  await p3.waitForFunction(() => window.__shared || /now$/.test(document.getElementById('prShare').textContent), null, { timeout: 20000 });
  if (!(await p3.evaluate(() => window.__shared))) await p3.click('#prShare');
  const shared = await p3.evaluate(() => window.__shared);
  ok('Shared files are full-resolution JPEGs with the photo metadata', shared && shared.length === 2 && shared.every(f => f.type === 'image/jpeg' && f.exif && f.w === 1800 && f.h === 1200), JSON.stringify(shared));
  const capped = await p3.evaluate(() => { const S = PostcardPress; Object.assign(S.printCfg, { printer: 'sheet-a4', layout: 'sheet', paper: 'a4', quality: 'best' }); return S.printJob().ppi; });
  ok('Phone: A4 sheet resolution capped to stay inside phone canvas limits', capped < 600 && capped >= 300, `${capped} ppi`);
  ok('No console errors (phone)', perr.length === 0, perr.slice(0, 2).join(' | '));
  await c3.close();

  await b.close(); server.close();
  const fails = results.filter(r => !r.p);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
