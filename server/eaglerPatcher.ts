import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

interface EpkHeader {
  magic: string;
  version: string;
  archiveName: string;
  comment: string;
  timestamp: bigint;
  compression: number;
}

interface EpkRecord {
  tag: 'HEAD' | 'FILE';
  name: string;
  data: Buffer;
}

function wrapBase6476(buf: Buffer): string {
  const b64 = buf.toString('base64');
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join('\n');
}

function snakeToCamel(input: string): string {
  return input.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

// Parse an uncompressed EAGPKG$$ ver2.0 EPK archive into header and ordered records
function parseEpk(buf: Buffer): {header: EpkHeader; records: EpkRecord[]} {
  const magic = buf.subarray(0, 8).toString('ascii');
  if (magic !== 'EAGPKG$$') {
    throw new Error(`Unsupported EPK magic: ${magic}`);
  }
  let p = 8;
  const verLen = buf[p++];
  const version = buf.subarray(p, p + verLen).toString('utf8');
  p += verLen;

  const archLen = buf[p++];
  const archiveName = buf.subarray(p, p + archLen).toString('utf8');
  p += archLen;

  const commentLen = buf.readUInt16BE(p);
  p += 2;
  const comment = buf.subarray(p, p + commentLen).toString('utf8');
  p += commentLen;

  const timestamp = buf.readBigUInt64BE(p);
  p += 8;
  p += 4; // record count
  const compression = buf[p++];

  if (compression !== 0x30 /* '0' */) {
    throw new Error(`Unsupported EPK compression flag: ${compression}`);
  }

  const records: EpkRecord[] = [];
  let first = true;
  while (p < buf.length) {
    if (!first) {
      if (buf[p] !== 0x3e /* '>' */) {
        throw new Error(`Corrupt EPK boundary at byte ${p}`);
      }
      p++;
    }
    first = false;
    const tag = buf.subarray(p, p + 4).toString('ascii');
    p += 4;
    if (tag === 'END$') {
      break;
    }
    if (tag !== 'HEAD' && tag !== 'FILE') {
      throw new Error(`Unexpected EPK record tag: ${tag}`);
    }
    const nameLen = buf[p++];
    const name = buf.subarray(p, p + nameLen).toString('utf8');
    p += nameLen;
    const dLen = buf.readUInt32BE(p);
    p += 4;

    if (tag === 'HEAD') {
      const data = Buffer.from(buf.subarray(p, p + dLen));
      records.push({tag: 'HEAD', name, data});
    } else {
      const data = Buffer.from(buf.subarray(p + 4, p + dLen - 1));
      records.push({tag: 'FILE', name, data});
    }
    p += dLen;
  }

  return {
    header: {magic, version, archiveName, comment, timestamp, compression},
    records,
  };
}

// Serialize header and records back into an EAGPKG$$ ver2.0 buffer with recalculated CRC32 checksums
function serializeEpk(header: EpkHeader, records: EpkRecord[]): Buffer {
  const chunks: Buffer[] = [];
  const verBuf = Buffer.from(header.version, 'utf8');
  const archBuf = Buffer.from(header.archiveName, 'utf8');
  const commentBuf = Buffer.from(header.comment, 'utf8');

  const lead = Buffer.alloc(
    8 + 1 + verBuf.length + 1 + archBuf.length + 2 + commentBuf.length + 8 + 4 + 1,
  );
  let p = 0;
  lead.write(header.magic, p, 'ascii');
  p += 8;
  lead[p++] = verBuf.length;
  verBuf.copy(lead, p);
  p += verBuf.length;
  lead[p++] = archBuf.length;
  archBuf.copy(lead, p);
  p += archBuf.length;
  lead.writeUInt16BE(commentBuf.length, p);
  p += 2;
  commentBuf.copy(lead, p);
  p += commentBuf.length;
  lead.writeBigUInt64BE(header.timestamp, p);
  p += 8;
  lead.writeUInt32BE(records.length, p);
  p += 4;
  lead[p++] = header.compression;
  chunks.push(lead);

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const prefix = i === 0 ? rec.tag : `>${rec.tag}`;
    const prefixBuf = Buffer.from(prefix, 'ascii');
    const nameBuf = Buffer.from(rec.name, 'utf8');

    if (rec.tag === 'HEAD') {
      const hdr = Buffer.alloc(prefixBuf.length + 1 + nameBuf.length + 4);
      let q = 0;
      prefixBuf.copy(hdr, q);
      q += prefixBuf.length;
      hdr[q++] = nameBuf.length;
      nameBuf.copy(hdr, q);
      q += nameBuf.length;
      hdr.writeUInt32BE(rec.data.length, q);
      chunks.push(hdr, rec.data);
    } else {
      const hdr = Buffer.alloc(prefixBuf.length + 1 + nameBuf.length + 4 + 4);
      let q = 0;
      prefixBuf.copy(hdr, q);
      q += prefixBuf.length;
      hdr[q++] = nameBuf.length;
      nameBuf.copy(hdr, q);
      q += nameBuf.length;
      hdr.writeUInt32BE(rec.data.length + 5, q);
      q += 4;
      hdr.writeUInt32BE(zlib.crc32(rec.data) >>> 0, q);
      chunks.push(hdr, rec.data, Buffer.from(':'));
    }
  }

  chunks.push(Buffer.from('>END$:::YEE:>', 'ascii'));
  return Buffer.concat(chunks);
}

function loadTurkishMappings(rootDir: string): {
  base263: Record<string, string>;
  extra: Record<string, string>;
} {
  const candidates = [
    path.join(rootDir, 'public', 'assets', 'aistudio', 'tr_tr_41557f7f.json'),
    path.join(rootDir, 'dist', 'assets', 'aistudio', 'tr_tr_41557f7f.json'),
  ];
  let base263: Record<string, string> = {};
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      base263 = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
      break;
    }
  }

  const extraCandidates = [
    path.join(rootDir, 'server', 'locales', 'tr_tr_extra.json'),
    path.join(rootDir, 'locales', 'tr_tr_extra.json'),
  ];
  let extra: Record<string, string> = {};
  for (const file of extraCandidates) {
    if (fs.existsSync(file)) {
      extra = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
      break;
    }
  }

  return {base263, extra};
}

function translateKey(
  key: string,
  fallbackEnglish: string,
  base263: Record<string, string>,
  extra: Record<string, string>,
): string {
  if (typeof extra[key] === 'string') {
    return extra[key];
  }
  if (typeof base263[key] === 'string') {
    return base263[key];
  }
  if (key.startsWith('gamerule.category.minecraft.')) {
    const legacy = `gamerule.category.${snakeToCamel(key.slice('gamerule.category.minecraft.'.length))}`;
    if (typeof base263[legacy] === 'string') {
      return base263[legacy];
    }
  }
  if (key.startsWith('gamerule.minecraft.')) {
    const legacy = `gamerule.${snakeToCamel(key.slice('gamerule.minecraft.'.length))}`;
    if (typeof base263[legacy] === 'string') {
      return base263[legacy];
    }
  }
  return fallbackEnglish;
}

function buildLangMapFromTemplate(
  templateJson: Record<string, string>,
  base263: Record<string, string>,
  extra: Record<string, string>,
  includeMenuBrand: boolean,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, fallback] of Object.entries(templateJson)) {
    out[key] = translateKey(key, fallback, base263, extra);
  }
  if (includeMenuBrand) {
    out['eagler.menu.brand'] = extra['eagler.menu.brand'] ?? 'ZefirCraft %s';
    out['eagler.menu.rewrittenBy'] = extra['eagler.menu.rewrittenBy'] ?? 'zefircraft.us.ci';
  }
  return out;
}

function replaceScriptTagBody(
  html: string,
  id: string,
  newBody: string,
  newDataSize: number,
  newRawSize?: number,
): string {
  const idToken = `id="${id}"`;
  const idIdx = html.indexOf(idToken);
  if (idIdx === -1) return html;
  const tagStart = html.lastIndexOf('<script', idIdx);
  const tagClose = html.indexOf('>', idIdx);
  const scriptEnd = html.indexOf('</script>', tagClose);
  if (tagStart === -1 || tagClose === -1 || scriptEnd === -1) return html;

  let openTag = html.slice(tagStart, tagClose + 1);
  openTag = openTag.replace(/data-size="\d+"/, `data-size="${newDataSize}"`);
  if (typeof newRawSize === 'number') {
    openTag = openTag.replace(/data-raw-size="\d+"/, `data-raw-size="${newRawSize}"`);
  }

  return `${html.slice(0, tagStart)}${openTag}${newBody}${html.slice(scriptEnd)}`;
}

function extractScriptTagBody(html: string, id: string): string | null {
  const idToken = `id="${id}"`;
  const idIdx = html.indexOf(idToken);
  if (idIdx === -1) return null;
  const tagClose = html.indexOf('>', idIdx);
  const scriptEnd = html.indexOf('</script>', tagClose);
  if (tagClose === -1 || scriptEnd === -1) return null;
  return html.slice(tagClose + 1, scriptEnd);
}

// Patch Eaglercraft 26.2 standalone index.html with Turkish language pack + ZefirCraft branding
export function patchEaglercraftClientHtml(indexPath: string, rootDir: string): boolean {
  if (!fs.existsSync(indexPath)) return false;

  const {base263, extra} = loadTurkishMappings(rootDir);
  if (Object.keys(base263).length === 0 && Object.keys(extra).length === 0) {
    return false;
  }

  let html = fs.readFileSync(indexPath, 'utf8');
  let changed = false;

  // 1) Patch inline assets.epk (Brotli) with tr_tr locale + ZefirCraft main-menu bottom-left strings
  const assetsB64 = extractScriptTagBody(html, 'eag-inline-assets-br');
  if (assetsB64) {
    const compressed = Buffer.from(assetsB64.replace(/\s+/g, ''), 'base64');
    const rawEpk = zlib.brotliDecompressSync(compressed);
    const {header, records} = parseEpk(rawEpk);

    const recordMap = new Map<string, EpkRecord>();
    for (const r of records) {
      if (r.tag === 'FILE') recordMap.set(r.name, r);
    }

    const mcEnRec = recordMap.get('assets/minecraft/lang/en_us.json');
    const eagEnRec = recordMap.get('assets/eagler/lang/en_us.json');
    const irisEnRec = recordMap.get('assets/iris/lang/en_us.json');
    const mcMetaRec = recordMap.get('pack.mcmeta');

    if (mcEnRec && mcMetaRec) {
      const mcEn = JSON.parse(mcEnRec.data.toString('utf8')) as Record<string, string>;
      const mcTr = buildLangMapFromTemplate(mcEn, base263, extra, true);
      mcTr['language.code'] = 'tr_tr';
      mcTr['language.name'] = 'Türkçe';
      mcTr['language.region'] = 'Türkiye';

      // Override menu bottom-left branding even if user picks English
      mcEn['eagler.menu.brand'] = extra['eagler.menu.brand'] ?? 'ZefirCraft %s';
      mcEn['eagler.menu.rewrittenBy'] = extra['eagler.menu.rewrittenBy'] ?? 'zefircraft.us.ci';
      mcEnRec.data = Buffer.from(JSON.stringify(mcEn), 'utf8');

      const newFiles: Array<{name: string; data: Buffer}> = [
        {
          name: 'assets/minecraft/lang/tr_tr.json',
          data: Buffer.from(JSON.stringify(mcTr), 'utf8'),
        },
      ];

      if (eagEnRec) {
        const eagEn = JSON.parse(eagEnRec.data.toString('utf8')) as Record<string, string>;
        const eagTr = buildLangMapFromTemplate(eagEn, base263, extra, true);
        eagEn['eagler.menu.brand'] = extra['eagler.menu.brand'] ?? 'ZefirCraft %s';
        eagEn['eagler.menu.rewrittenBy'] = extra['eagler.menu.rewrittenBy'] ?? 'zefircraft.us.ci';
        eagEnRec.data = Buffer.from(JSON.stringify(eagEn), 'utf8');
        newFiles.push({
          name: 'assets/eagler/lang/tr_tr.json',
          data: Buffer.from(JSON.stringify(eagTr), 'utf8'),
        });
      }

      if (irisEnRec) {
        const irisEn = JSON.parse(irisEnRec.data.toString('utf8')) as Record<string, string>;
        const irisTr = buildLangMapFromTemplate(irisEn, base263, extra, false);
        newFiles.push({
          name: 'assets/iris/lang/tr_tr.json',
          data: Buffer.from(JSON.stringify(irisTr), 'utf8'),
        });
      }

      // Register Türkçe (Türkiye) in root pack.mcmeta
      const mcMeta = JSON.parse(mcMetaRec.data.toString('utf8')) as {
        pack?: {description?: string; [k: string]: unknown};
        language?: Record<string, {name: string; region: string; bidirectional: boolean}>;
      };
      if (mcMeta.pack) {
        mcMeta.pack.description = 'ZefirCraft 26.2';
      }
      mcMeta.language = {
        ...(mcMeta.language ?? {}),
        tr_tr: {name: 'Türkçe', region: 'Türkiye', bidirectional: false},
      };
      mcMetaRec.data = Buffer.from(JSON.stringify(mcMeta), 'utf8');

      // Replace existing or insert new tr_tr files right before pack.mcmeta
      const upsertNames = new Set(newFiles.map((f) => f.name));
      const updatedRecords: EpkRecord[] = [];
      for (const r of records) {
        if (r.tag === 'FILE' && upsertNames.has(r.name)) {
          continue;
        }
        if (r.tag === 'FILE' && r.name === 'pack.mcmeta') {
          for (const nf of newFiles) {
            updatedRecords.push({tag: 'FILE', name: nf.name, data: nf.data});
          }
        }
        updatedRecords.push(r);
      }

      const nextRawEpk = serializeEpk(header, updatedRecords);
      const nextCompressed = zlib.brotliCompressSync(nextRawEpk, {
        params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 5},
      });
      const nextB64 = wrapBase6476(nextCompressed);

      html = replaceScriptTagBody(
        html,
        'eag-inline-assets-br',
        nextB64,
        nextCompressed.length,
        nextRawEpk.length,
      );
      changed = true;
    }
  }

  // 2) Inject lang: "tr_tr" into window.eaglercraftXOpts so the client starts directly in Turkish
  if (html.includes('window.eaglercraftXOpts = {') && !html.includes('lang: "tr_tr"')) {
    html = html.replace(
      'window.eaglercraftXOpts = {',
      'window.eaglercraftXOpts = {\n\t\t\tlang: "tr_tr",',
    );
    changed = true;
  }

  // 3) Update boot screen title/text branding to ZefirCraft (Turkish)
  const titleReplaced = html.replace(
    /<title>[^<]*<\/title>/,
    '<title>ZefirCraft — zefircraft.us.ci</title>',
  );
  if (titleReplaced !== html) {
    html = titleReplaced;
    changed = true;
  }
  const htmlReplacements: Array<[string, string]> = [
    ['alt="EaglercraftX Wasm-GC"', 'alt="ZefirCraft"'],
    ['Loading Eaglercraft 26.2 runtime…', 'ZefirCraft başlatılıyor…'],
    ['Downloading assets… ', 'Varlıklar indiriliyor… '],
  ];
  for (const [from, to] of htmlReplacements) {
    if (html.includes(from)) {
      html = html.replace(from, to);
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(indexPath, html, 'utf8');
  }
  return changed;
}
