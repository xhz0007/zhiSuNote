import zlib from 'zlib';

export interface ZipEntry {
  name: string;
  data: Buffer | string;
  mtime?: Date;
}

/**
 * Creates a standard PKZIP archive buffer in memory without any external dependencies.
 * Uses Node.js built-in zlib.deflateRawSync and zlib.crc32.
 */
export function createZipArchive(entries: ZipEntry[]): Buffer {
  const localHeaders: Buffer[] = [];
  const centralHeaders: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const filenameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = zlib.crc32(dataBuf);
    const compressed = zlib.deflateRawSync(dataBuf);

    const mtime = entry.mtime || new Date();
    const dosTime =
      ((mtime.getHours() & 0x1f) << 11) |
      ((mtime.getMinutes() & 0x3f) << 5) |
      ((mtime.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((mtime.getFullYear() - 1980) & 0x7f) << 9) |
      (((mtime.getMonth() + 1) & 0x0f) << 5) |
      (mtime.getDate() & 0x1f);

    // Local file header (30 bytes + filename)
    const lh = Buffer.alloc(30 + filenameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);         // Signature
    lh.writeUInt16LE(20, 4);                 // Version needed (2.0)
    lh.writeUInt16LE(0x0800, 6);             // General purpose bit flag (UTF-8)
    lh.writeUInt16LE(8, 8);                  // Compression method (Deflate)
    lh.writeUInt16LE(dosTime, 10);           // Last mod file time
    lh.writeUInt16LE(dosDate, 12);           // Last mod file date
    lh.writeUInt32LE(crc, 14);               // CRC-32
    lh.writeUInt32LE(compressed.length, 18); // Compressed size
    lh.writeUInt32LE(dataBuf.length, 22);    // Uncompressed size
    lh.writeUInt16LE(filenameBuf.length, 26);// Filename length
    lh.writeUInt16LE(0, 28);                 // Extra field length
    filenameBuf.copy(lh, 30);

    localHeaders.push(lh, compressed);

    // Central directory file header (46 bytes + filename)
    const ch = Buffer.alloc(46 + filenameBuf.length);
    ch.writeUInt32LE(0x02014b50, 0);         // Signature
    ch.writeUInt16LE(20, 4);                 // Version made by
    ch.writeUInt16LE(20, 6);                 // Version needed
    ch.writeUInt16LE(0x0800, 8);             // General purpose bit flag (UTF-8)
    ch.writeUInt16LE(8, 10);                 // Compression method (Deflate)
    ch.writeUInt16LE(dosTime, 12);           // Last mod file time
    ch.writeUInt16LE(dosDate, 14);           // Last mod file date
    ch.writeUInt32LE(crc, 16);               // CRC-32
    ch.writeUInt32LE(compressed.length, 20); // Compressed size
    ch.writeUInt32LE(dataBuf.length, 24);    // Uncompressed size
    ch.writeUInt16LE(filenameBuf.length, 28);// Filename length
    ch.writeUInt16LE(0, 30);                 // Extra field length
    ch.writeUInt16LE(0, 32);                 // Comment length
    ch.writeUInt16LE(0, 34);                 // Disk number start
    ch.writeUInt16LE(0, 36);                 // Internal file attributes
    ch.writeUInt32LE(0, 38);                 // External file attributes
    ch.writeUInt32LE(offset, 42);            // Relative offset of local header
    filenameBuf.copy(ch, 46);

    centralHeaders.push(ch);
    offset += lh.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralHeaders);

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);           // Signature
  eocd.writeUInt16LE(0, 4);                    // Number of this disk
  eocd.writeUInt16LE(0, 6);                    // Disk with start of central directory
  eocd.writeUInt16LE(entries.length, 8);        // Total entries on this disk
  eocd.writeUInt16LE(entries.length, 10);       // Total entries
  eocd.writeUInt32LE(centralDir.length, 12);   // Central directory size
  eocd.writeUInt32LE(offset, 16);              // Offset of start of central directory
  eocd.writeUInt16LE(0, 20);                   // ZIP file comment length

  return Buffer.concat([...localHeaders, centralDir, eocd]);
}
