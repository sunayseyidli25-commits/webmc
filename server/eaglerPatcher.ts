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

function snakeToCamel(input: string): string {
  return input.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

// Parse an uncompressed EAGPKG$$ ver2.0 EPK archive using zero-copy subarray views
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
      records.push({tag: 'HEAD', name, data: buf.subarray(p, p + dLen)});
    } else {
      records.push({tag: 'FILE', name, data: buf.subarray(p + 4, p + dLen - 1)});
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

  const lead = Buffer.allocUnsafe(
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

  const colonBuf = Buffer.from(':');
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const prefix = i === 0 ? rec.tag : `>${rec.tag}`;
    const prefixBuf = Buffer.from(prefix, 'ascii');
    const nameBuf = Buffer.from(rec.name, 'utf8');

    if (rec.tag === 'HEAD') {
      const hdr = Buffer.allocUnsafe(prefixBuf.length + 1 + nameBuf.length + 4);
      let q = 0;
      prefixBuf.copy(hdr, q);
      q += prefixBuf.length;
      hdr[q++] = nameBuf.length;
      nameBuf.copy(hdr, q);
      q += nameBuf.length;
      hdr.writeUInt32BE(rec.data.length, q);
      chunks.push(hdr, rec.data);
    } else {
      const hdr = Buffer.allocUnsafe(prefixBuf.length + 1 + nameBuf.length + 4 + 4);
      let q = 0;
      prefixBuf.copy(hdr, q);
      q += prefixBuf.length;
      hdr[q++] = nameBuf.length;
      nameBuf.copy(hdr, q);
      q += nameBuf.length;
      hdr.writeUInt32BE(rec.data.length + 5, q);
      q += 4;
      hdr.writeUInt32BE(zlib.crc32(rec.data) >>> 0, q);
      chunks.push(hdr, rec.data, colonBuf);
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

// Keep EPK parsing & serialization scoped so temporary Buffers become eligible for GC before Brotli compression
function buildPatchedRawEpk(rawEpk: Buffer, rootDir: string): Buffer | null {
  const {base263, extra} = loadTurkishMappings(rootDir);
  if (Object.keys(base263).length === 0 && Object.keys(extra).length === 0) {
    return null;
  }

  const {header, records} = parseEpk(rawEpk);
  const recordMap = new Map<string, EpkRecord>();
  for (const r of records) {
    if (r.tag === 'FILE') recordMap.set(r.name, r);
  }

  const mcEnRec = recordMap.get('assets/minecraft/lang/en_us.json');
  const eagEnRec = recordMap.get('assets/eagler/lang/en_us.json');
  const irisEnRec = recordMap.get('assets/iris/lang/en_us.json');
  const mcMetaRec = recordMap.get('pack.mcmeta');

  if (!mcEnRec || !mcMetaRec) {
    return null;
  }

  const mcEn = JSON.parse(mcEnRec.data.toString('utf8')) as Record<string, string>;
  const mcTr = buildLangMapFromTemplate(mcEn, base263, extra, true);
  mcTr['language.code'] = 'tr_tr';
  mcTr['language.name'] = 'Türkçe';
  mcTr['language.region'] = 'Türkiye';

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

  return serializeEpk(header, updatedRecords);
}

function patchAssetsScriptBytes(
  srcFd: number,
  bodyStart: number,
  bodyEnd: number,
  rootDir: string,
): {compressed: Buffer; rawSize: number} | null {
  const len = bodyEnd - bodyStart;
  if (len <= 0) return null;

  let compressedIn: Buffer | null = null;
  {
    const b64Buf = Buffer.allocUnsafe(len);
    let readPos = 0;
    while (readPos < len) {
      const n = fs.readSync(srcFd, b64Buf, readPos, len - readPos, bodyStart + readPos);
      if (n <= 0) break;
      readPos += n;
    }
    compressedIn = Buffer.from(b64Buf.toString('latin1'), 'base64');
  }

  let nextRawEpk: Buffer | null = null;
  {
    const rawEpk = zlib.brotliDecompressSync(compressedIn);
    compressedIn = null;
    nextRawEpk = buildPatchedRawEpk(rawEpk, rootDir);
  }

  if (!nextRawEpk) return null;

  const rawSize = nextRawEpk.length;
  // Use quality 4 + 512 KB sliding window (lgwin=19) to keep Render free-tier native RAM minimal
  const compressed = zlib.brotliCompressSync(nextRawEpk, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
      [zlib.constants.BROTLI_PARAM_LGWIN]: 19,
    },
  });
  return {compressed, rawSize};
}

function findPatternOffset(
  fd: number,
  fileSize: number,
  needle: Buffer,
  startOffset: number,
  endOffset: number,
): number {
  const chunkSize = 1024 * 1024;
  const overlap = Math.max(128, needle.length);
  const buf = Buffer.allocUnsafe(chunkSize);
  let pos = startOffset;

  while (pos < endOffset) {
    const toRead = Math.min(chunkSize, endOffset - pos);
    const n = fs.readSync(fd, buf, 0, toRead, pos);
    if (n <= 0) break;
    const idx = buf.subarray(0, n).indexOf(needle);
    if (idx !== -1) {
      return pos + idx;
    }
    if (pos + n >= endOffset) break;
    pos += Math.max(1, n - overlap);
  }
  return -1;
}

function copyByteRange(srcFd: number, dstFd: number, start: number, end: number): void {
  const chunkSize = 1024 * 1024;
  const buf = Buffer.allocUnsafe(chunkSize);
  let pos = start;
  while (pos < end) {
    const toRead = Math.min(chunkSize, end - pos);
    const n = fs.readSync(srcFd, buf, 0, toRead, pos);
    if (n <= 0) break;
    let written = 0;
    while (written < n) {
      written += fs.writeSync(dstFd, buf, written, n - written);
    }
    pos += n;
  }
}

function writeBase64Wrapped76(dstFd: number, data: Buffer): void {
  // 57 raw bytes = exactly 76 base64 chars (1 complete line) so chunk boundaries never split lines
  const batchBytes = 57 * 400;
  fs.writeSync(dstFd, '\n', undefined, 'utf8');
  for (let offset = 0; offset < data.length; offset += batchBytes) {
    const slice = data.subarray(offset, Math.min(data.length, offset + batchBytes));
    const b64 = slice.toString('base64');
    const lines: string[] = [];
    for (let i = 0; i < b64.length; i += 76) {
      lines.push(b64.slice(i, i + 76));
    }
    const prefix = offset === 0 ? '' : '\n';
    fs.writeSync(dstFd, `${prefix}${lines.join('\n')}`, undefined, 'utf8');
  }
  fs.writeSync(dstFd, '\n', undefined, 'utf8');
}

function applyHtmlTailPatches(
  htmlChunk: string,
  assetsSizes?: {compressedSize: number; rawSize: number},
): {text: string; changed: boolean} {
  let out = htmlChunk;
  let changed = false;

  if (out.includes('window.eaglercraftXOpts = {') && !out.includes('lang: "tr_tr"')) {
    out = out.replace(
      'window.eaglercraftXOpts = {',
      'window.eaglercraftXOpts = {\n\t\t\tlang: "tr_tr",',
    );
    changed = true;
  }

  // Keep embedded server worker's hardcoded asset sizes in sync with patched assets.epk
  if (assetsSizes) {
    const withWorkerCompSize = out.replace(
      /base64Bytes\(encoded,\s*\d+,\s*(\\*")asset\1\)/,
      `base64Bytes(encoded, ${assetsSizes.compressedSize}, $1asset$1)`,
    );
    if (withWorkerCompSize !== out) {
      out = withWorkerCompSize;
      changed = true;
    }
    const withWorkerRawSize = out.replace(
      /brotliDecodeInto\(brotli,\s*compressed,\s*new Uint8Array\(\d+\)\)/,
      `brotliDecodeInto(brotli, compressed, new Uint8Array(${assetsSizes.rawSize}))`,
    );
    if (withWorkerRawSize !== out) {
      out = withWorkerRawSize;
      changed = true;
    }
  }

  const titleReplaced = out.replace(
    /<title>[^<]*<\/title>/,
    '<title>ZefirCraft — zefircraft.us.ci</title>',
  );
  if (titleReplaced !== out) {
    out = titleReplaced;
    changed = true;
  }

  const htmlReplacements: Array<[string, string]> = [
    ['alt="EaglercraftX Wasm-GC"', 'alt="ZefirCraft"'],
    ['Loading Eaglercraft 26.2 runtime…', 'ZefirCraft başlatılıyor…'],
    ['Downloading assets… ', 'Varlıklar indiriliyor… '],
  ];
  for (const [from, to] of htmlReplacements) {
    if (out.includes(from)) {
      out = out.replace(from, to);
      changed = true;
    }
  }

  return {text: out, changed};
}

// Stream-patch Eaglercraft 26.2 standalone index.html with Turkish language pack + ZefirCraft branding (~80 MB max RSS)
export function patchEaglercraftClientHtml(indexPath: string, rootDir: string): boolean {
  if (!fs.existsSync(indexPath)) return false;

  const stat = fs.statSync(indexPath);
  const fileSize = stat.size;

  // Small multi-file index.html path
  if (fileSize <= 4 * 1024 * 1024) {
    const html = fs.readFileSync(indexPath, 'utf8');
    const {text, changed} = applyHtmlTailPatches(html);
    if (changed) {
      fs.writeFileSync(indexPath, text, 'utf8');
    }
    return changed;
  }

  const srcFd = fs.openSync(indexPath, 'r');
  const tmpOutPath = `${indexPath}.patch.tmp`;
  let dstFd: number | null = null;
  let wroteTmp = false;

  try {
    const idOffset = findPatternOffset(
      srcFd,
      fileSize,
      Buffer.from('id="eag-inline-assets-br"'),
      0,
      fileSize,
    );

    let tagStart = -1;
    let tagClose = -1;
    let scriptEnd = -1;
    let openTagUpdated = '';
    let assetsPatched: {compressed: Buffer; rawSize: number} | null = null;

    if (idOffset !== -1) {
      const winStart = Math.max(0, idOffset - 1024);
      const winLen = Math.min(fileSize - winStart, 2048);
      const winBuf = Buffer.allocUnsafe(winLen);
      fs.readSync(srcFd, winBuf, 0, winLen, winStart);
      const winStr = winBuf.toString('utf8');
      const idRel = winStr.indexOf('id="eag-inline-assets-br"');
      const relStart = idRel !== -1 ? winStr.lastIndexOf('<script', idRel) : -1;
      const relClose = idRel !== -1 ? winStr.indexOf('>', idRel) : -1;

      if (relStart !== -1 && relClose !== -1) {
        tagStart = winStart + relStart;
        tagClose = winStart + relClose;
        scriptEnd = findPatternOffset(
          srcFd,
          fileSize,
          Buffer.from('</script>'),
          tagClose + 1,
          fileSize,
        );
        if (scriptEnd !== -1) {
          assetsPatched = patchAssetsScriptBytes(srcFd, tagClose + 1, scriptEnd, rootDir);
          if (assetsPatched) {
            let openTag = winStr.slice(relStart, relClose + 1);
            openTag = openTag.replace(/data-size="\d+"/, `data-size="${assetsPatched.compressed.length}"`);
            openTag = openTag.replace(/data-raw-size="\d+"/, `data-raw-size="${assetsPatched.rawSize}"`);
            openTagUpdated = openTag;
          }
        }
      }
    }

    const tailMinStart = assetsPatched ? scriptEnd : 0;
    const tailStart = Math.max(tailMinStart, fileSize - 2 * 1024 * 1024);
    const tailLen = fileSize - tailStart;
    const tailBuf = Buffer.allocUnsafe(tailLen);
    let tailRead = 0;
    while (tailRead < tailLen) {
      const n = fs.readSync(srcFd, tailBuf, tailRead, tailLen - tailRead, tailStart + tailRead);
      if (n <= 0) break;
      tailRead += n;
    }
    const tailRes = applyHtmlTailPatches(
      tailBuf.toString('utf8'),
      assetsPatched
        ? {compressedSize: assetsPatched.compressed.length, rawSize: assetsPatched.rawSize}
        : undefined,
    );

    if (!assetsPatched && !tailRes.changed) {
      return false;
    }

    dstFd = fs.openSync(tmpOutPath, 'w');
    wroteTmp = true;

    if (assetsPatched && tagStart !== -1 && scriptEnd !== -1) {
      copyByteRange(srcFd, dstFd, 0, tagStart);
      fs.writeSync(dstFd, openTagUpdated, undefined, 'utf8');
      writeBase64Wrapped76(dstFd, assetsPatched.compressed);
      assetsPatched = null;
      copyByteRange(srcFd, dstFd, scriptEnd, tailStart);
    } else {
      copyByteRange(srcFd, dstFd, 0, tailStart);
    }

    fs.writeSync(dstFd, tailRes.text, undefined, 'utf8');
    fs.closeSync(dstFd);
    dstFd = null;
    fs.closeSync(srcFd);

    fs.renameSync(tmpOutPath, indexPath);
    wroteTmp = false;
    return true;
  } finally {
    try {
      fs.closeSync(srcFd);
    } catch {
      // Already closed
    }
    if (dstFd !== null) {
      try {
        fs.closeSync(dstFd);
      } catch {
        // Ignore
      }
    }
    if (wroteTmp && fs.existsSync(tmpOutPath)) {
      try {
        fs.unlinkSync(tmpOutPath);
      } catch {
        // Ignore cleanup
      }
    }
  }
}
