import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {pipeline} from 'stream/promises';
import {Transform} from 'stream';

interface ZipEntryMeta {
  fileName: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isDirectory: boolean;
}

export class ZipExtractError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function findEocdOffset(tail: Buffer): number {
  // Search backwards for EOCD signature 0x06054b50 (PK\x05\x06)
  for (let i = tail.length - 22; i >= 0; i--) {
    if (
      tail[i] === 0x50 &&
      tail[i + 1] === 0x4b &&
      tail[i + 2] === 0x05 &&
      tail[i + 3] === 0x06
    ) {
      const commentLen = tail.readUInt16LE(i + 20);
      if (i + 22 + commentLen === tail.length) {
        return i;
      }
    }
  }
  return -1;
}

function readCentralDirectoryEntries(fd: number, fileSize: number): ZipEntryMeta[] {
  const maxTail = Math.min(fileSize, 65535 + 22);
  if (maxTail < 22) {
    throw new ZipExtractError('ZIP dosyası bozuk veya eksik.');
  }

  const tailBuf = Buffer.allocUnsafe(maxTail);
  fs.readSync(fd, tailBuf, 0, maxTail, fileSize - maxTail);

  const eocdPos = findEocdOffset(tailBuf);
  if (eocdPos === -1) {
    throw new ZipExtractError('Geçerli bir ZIP arşivi bulunamadı.');
  }

  const totalEntries = tailBuf.readUInt16LE(eocdPos + 10);
  const cdSize = tailBuf.readUInt32LE(eocdPos + 12);
  const cdOffset = tailBuf.readUInt32LE(eocdPos + 16);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ZipExtractError('ZIP64 biçimi desteklenmiyor.');
  }
  if (totalEntries === 0) {
    throw new ZipExtractError('Yüklenen ZIP dosyası boş.');
  }
  if (totalEntries > 500) {
    throw new ZipExtractError('ZIP arşivi çok fazla dosya içeriyor.');
  }
  if (cdSize > 16 * 1024 * 1024 || cdOffset + cdSize > fileSize) {
    throw new ZipExtractError('ZIP dizin tablosu geçersiz.');
  }

  const cdBuf = Buffer.allocUnsafe(cdSize);
  fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

  const entries: ZipEntryMeta[] = [];
  let p = 0;

  for (let i = 0; i < totalEntries && p + 46 <= cdBuf.length; i++) {
    const sig = cdBuf.readUInt32LE(p);
    if (sig !== 0x02014b50) {
      throw new ZipExtractError('ZIP merkezi dizin başlığı bozuk.');
    }

    const gpFlag = cdBuf.readUInt16LE(p + 8);
    const compressionMethod = cdBuf.readUInt16LE(p + 10);
    const compressedSize = cdBuf.readUInt32LE(p + 20);
    const uncompressedSize = cdBuf.readUInt32LE(p + 24);
    const fileNameLen = cdBuf.readUInt16LE(p + 28);
    const extraLen = cdBuf.readUInt16LE(p + 30);
    const commentLen = cdBuf.readUInt16LE(p + 32);
    const localHeaderOffset = cdBuf.readUInt32LE(p + 42);

    const nameStart = p + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd + extraLen + commentLen > cdBuf.length) {
      throw new ZipExtractError('ZIP dosya kaydı bozuk.');
    }

    const encoding = gpFlag & 0x0800 ? 'utf8' : 'latin1';
    const fileName = cdBuf.subarray(nameStart, nameEnd).toString(encoding);

    entries.push({
      fileName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: fileName.endsWith('/'),
    });

    p = nameEnd + extraLen + commentLen;
  }

  return entries;
}

// Stream-extract a ZIP archive with constant ~2 MB RAM usage, enforcing Zip-Slip and size limits
export async function streamExtractZipToDir(
  zipFilePath: string,
  destDir: string,
  maxUncompressedBytes = 250 * 1024 * 1024,
): Promise<void> {
  const stat = fs.statSync(zipFilePath);
  const fd = fs.openSync(zipFilePath, 'r');

  let validatedEntries: Array<{entry: ZipEntryMeta; segments: string[]}> = [];

  try {
    const entries = readCentralDirectoryEntries(fd, stat.size);
    let declaredTotal = 0;

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const normalized = entry.fileName.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!normalized || normalized.includes('\0')) continue;
      if (normalized.startsWith('__MACOSX/') || normalized.endsWith('/.DS_Store')) continue;

      const segments = normalized.split('/').filter(Boolean);
      if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
        throw new ZipExtractError('Güvenlik ihlali: Geçersiz arşiv yolu tespit edildi.');
      }

      declaredTotal += Math.max(0, entry.uncompressedSize);
      if (declaredTotal > maxUncompressedBytes) {
        throw new ZipExtractError('Arşiv boyutu izin verilen sınırı aşıyor.');
      }

      validatedEntries.push({entry, segments});
    }

    if (validatedEntries.length === 0) {
      throw new ZipExtractError('ZIP arşivinde geçerli istemci dosyası bulunamadı.');
    }

    // Strip single common top-level wrapper folder if every file shares it
    const firstFolder =
      validatedEntries[0].segments.length > 1 ? validatedEntries[0].segments[0] : null;
    const hasCommonWrapper =
      firstFolder !== null &&
      validatedEntries.every((item) => item.segments.length > 1 && item.segments[0] === firstFolder);

    let actualTotalWritten = 0;
    const localHeaderBuf = Buffer.allocUnsafe(30);

    for (const item of validatedEntries) {
      const relSegments = hasCommonWrapper ? item.segments.slice(1) : item.segments;
      if (relSegments.length === 0) continue;
      const relPath = relSegments.join('/');
      if (relPath === 'README.md') continue;

      const destPath = path.resolve(destDir, relPath);
      if (!destPath.startsWith(destDir + path.sep)) {
        throw new ZipExtractError('Güvenlik ihlali: Hedef dizin dışına yazım engellendi.');
      }

      const {localHeaderOffset, compressedSize, compressionMethod} = item.entry;
      if (localHeaderOffset + 30 > stat.size) {
        throw new ZipExtractError('ZIP yerel dosya başlığı geçersiz.');
      }

      fs.readSync(fd, localHeaderBuf, 0, 30, localHeaderOffset);
      if (localHeaderBuf.readUInt32LE(0) !== 0x04034b50) {
        throw new ZipExtractError('ZIP yerel dosya imzası bozuk.');
      }
      const lfhNameLen = localHeaderBuf.readUInt16LE(26);
      const lfhExtraLen = localHeaderBuf.readUInt16LE(28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const dataEnd = dataStart + compressedSize;

      if (dataEnd > stat.size) {
        throw new ZipExtractError('ZIP veri aralığı dosya boyutunu aşıyor.');
      }

      fs.mkdirSync(path.dirname(destPath), {recursive: true});

      if (compressedSize === 0) {
        fs.writeFileSync(destPath, Buffer.alloc(0));
        continue;
      }

      const byteLimiter = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          actualTotalWritten += chunk.length;
          if (actualTotalWritten > maxUncompressedBytes) {
            cb(new ZipExtractError('Arşiv boyutu izin verilen sınırı aşıyor.'));
            return;
          }
          cb(null, chunk);
        },
      });

      const sourceStream = fs.createReadStream(zipFilePath, {
        start: dataStart,
        end: dataEnd - 1,
        highWaterMark: 256 * 1024,
      });
      const destStream = fs.createWriteStream(destPath, {highWaterMark: 256 * 1024});

      if (compressionMethod === 0) {
        await pipeline(sourceStream, byteLimiter, destStream);
      } else if (compressionMethod === 8) {
        await pipeline(sourceStream, zlib.createInflateRaw(), byteLimiter, destStream);
      } else {
        throw new ZipExtractError(`Desteklenmeyen ZIP sıkıştırma yöntemi: ${compressionMethod}`);
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}
