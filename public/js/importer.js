// Reads PDF, Word (.docx) and text files on the phone itself; nothing is uploaded.
const MAX_BYTES = 40e6;
export class ImportError extends Error {}

export async function readFile(file) {
  if (file.size > MAX_BYTES) throw new ImportError('That file is over 40 MB. Try a smaller one.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...b) => b.every((v, i) => bytes[i] === v);
  const ext = file.name.toLowerCase().split('.').pop();
  let text;
  if (starts(0x25, 0x50, 0x44, 0x46) || ext === 'pdf') text = await readPdf(bytes);
  else if (starts(0x50, 0x4b) && ext !== 'pages') text = await readDocx(bytes);
  else if (['txt', 'md', 'markdown', 'text'].includes(ext) || file.type === 'text/plain') text = decodeText(bytes);
  else if (ext === 'doc') throw new ImportError('Older .doc files are not supported. Save it as .docx or PDF, then import that.');
  else if (ext === 'pages') throw new ImportError('Pages files are not supported. In Pages, export it as Word or PDF, then import that.');
  else throw new ImportError('That file type is not supported. Use PDF, Word (.docx) or a text file.');
  text = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new ImportError('No text was found in that file.');
  return text;
}

export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/* ---------- PDF ---------- */
async function readPdf(bytes) {
  const pdfjs = await import('/vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const page = await doc.getPage(n);
      pages.push(toLines((await page.getTextContent()).items));
      page.cleanup();
    }
    const text = joinLines(pages);
    if (!text) throw new ImportError('That PDF has no readable text. It is probably a scan or a photo.');
    return text;
  } catch (e) {
    if (e instanceof ImportError) throw e;
    if (e?.name === 'PasswordException') throw new ImportError('That PDF is locked with a password. Import an unlocked copy.');
    throw new ImportError('That PDF could not be read. It may be damaged.');
  } finally { task.destroy(); }
}

/** Groups PDF text fragments into visual lines. */
export function toLines(items) {
  const lines = [];
  let line = null;
  for (const it of items) {
    if (it.str === undefined) continue;
    const [x, y, h] = [it.transform[4], it.transform[5], it.height || 0];
    if (it.str.trim()) {
      if (!line || Math.abs(y - line.y) > Math.max(line.h, h) * 0.5) { line = { text: '', y, h, right: 0 }; lines.push(line); }
      else if (x - line.right > h * 0.15 && !/\s$/.test(line.text)) line.text += ' ';
      line.h = Math.max(line.h, h);
      line.right = Math.max(line.right, x + (it.width || 0));
      line.text += it.str;
    } else if (line && it.str && !/\s$/.test(line.text)) line.text += ' ';
  }
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }));
}

/** Undoes PDF line wrapping, so each paragraph is one block that reflows at any text size. */
export function joinLines(pages) {
  const isPageNumber = (l) => /^(page\s*)?[-–]?\s*\d{1,4}\s*[-–]?(\s*(of|\/)\s*\d{1,4})?$/i.test(l.text);
  // Running headers and footers: the same words (ignoring numbers) at the same height on most pages.
  const key = (l) => `${l.text.replace(/\d+/g, '#')}@${Math.round(l.y / 4)}`;
  const edges = pages.map((p) => new Set([...p.slice(0, 2), ...p.slice(-2)].map(key)));
  const repeats = (l, n) => edges[n].has(key(l)) && edges.filter((e) => e.has(key(l))).length >= Math.max(2, pages.length / 2);
  const paras = [];
  let prev = null;
  for (const [n, whole] of pages.entries()) {
    const page = whole.filter((l) => !repeats(l, n));
    const lines = page.filter((l, i) => !((i === 0 || i === page.length - 1) && page.length > 1 && isPageNumber(l)));
    const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
    const usual = gaps[Math.floor((gaps.length - 1) / 2)] || 0;
    const edge = Math.max(0, ...lines.map((l) => l.right));
    lines.forEach((l, i) => {
      const ended = prev && /[.!?:]["'”’)]*$/.test(prev.text);
      let fresh;
      if (!prev) fresh = true;
      else if (i === 0) fresh = ended;
      else {
        const gap = prev.y - l.y;
        fresh = gap <= 0 || gap > usual * 1.35 || Math.abs(prev.h - l.h) > l.h * 0.15
          || prev.right < edge * 0.75 || /^([•●▪◦‣*–-]|\d{1,3}[.)])\s/.test(l.text);
      }
      if (fresh) paras.push(l.text);
      else paras[paras.length - 1] += (/\S-$/.test(prev.text) ? '' : ' ') + l.text;
      prev = l;
    });
  }
  return paras.join('\n\n');
}

/* ---------- Word ---------- */
async function readDocx(bytes) {
  let xml;
  try { xml = await unzipEntry(bytes, 'word/document.xml'); }
  catch (e) { throw e instanceof ImportError ? e : new ImportError('That document could not be read. It may be damaged.'); }
  if (!xml) throw new ImportError('That is not a Word document. Use PDF, Word (.docx) or a text file.');
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
  const out = [];
  for (const p of doc.getElementsByTagNameNS('*', 'p')) {
    if (!p.namespaceURI.includes('wordprocessingml') || p.closest('Fallback')) continue;
    let text = '';
    for (const n of p.getElementsByTagNameNS('*', '*')) {
      if (!['t', 'tab', 'br', 'cr', 'noBreakHyphen'].includes(n.localName) || n.closest('p') !== p || n.parentElement.localName !== 'r') continue;
      if (n.closest('moveFrom')) continue; // tracked move: the text also appears where it was moved to
      text += n.localName === 't' ? n.textContent : n.localName === 'tab' ? ' ' : n.localName === 'noBreakHyphen' ? '-' : '\n';
    }
    if (text.trim()) out.push(text.trim());
  }
  return out.join('\n\n');
}

export async function unzipEntry(bytes, name) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('not a zip');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n -= 1) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('bad zip');
    const nameLen = v.getUint16(at + 28, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen)) === name) {
      const method = v.getUint16(at + 10, true);
      const size = v.getUint32(at + 20, true);
      if (v.getUint32(at + 24, true) > MAX_BYTES) throw new ImportError('That document is too large to import.');
      const local = v.getUint32(at + 42, true);
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + size);
      if (method === 0) return data;
      if (method !== 8) throw new Error('unknown compression');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return null;
}
