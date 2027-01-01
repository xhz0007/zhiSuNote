const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.[^.]*)?$/i;
const MAX_FILENAME_LENGTH = 120;

/**
 * Repair and sanitize a filename uploaded through multipart/form-data.
 * - Strips path components sent by legacy clients
 * - Repairs UTF-8 bytes that were mis-decoded as Latin-1 (common with Chinese
 *   filenames coming from browsers / curl on some platforms)
 * - Removes control characters and normalizes Unicode to NFC
 */
export function normalizeUploadFilename(original: string | undefined | null): string {
  let name = String(original ?? '').trim();

  // Some clients send a full local path (e.g. C:\Users\me\photo.png)
  const pathParts = name.split(/[\\/]/);
  name = pathParts[pathParts.length - 1] || '';

  // Mojibake repair: e.g. "æµ‹è¯•.png" (UTF-8 bytes decoded as Latin-1)
  if (/[\u0080-\u00ff]/.test(name) && !/[\u4e00-\u9fff]/.test(name)) {
    const rawBytes = Buffer.from(name, 'latin1');
    const decoded = rawBytes.toString('utf8');
    if (
      decoded &&
      !decoded.includes('\ufffd') &&
      Buffer.from(decoded, 'utf8').equals(rawBytes)
    ) {
      name = decoded;
    }
  }

  name = name
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();

  if (!name || name === '.' || name === '..') {
    name = 'file';
  }
  return name;
}

/**
 * Sanitize a user-supplied title into a filename that is valid on Windows,
 * macOS and Linux (invalid characters, trailing dots/spaces, reserved device
 * names, excessive length).
 */
export function sanitizeFilename(input: string, fallback = 'untitled'): string {
  let name = String(input ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .trim();

  // Windows does not allow filenames ending with a dot or a space
  name = name.replace(/[. ]+$/g, '').trim();
  if (!name || name === '.' || name === '..') {
    return fallback;
  }

  if (WINDOWS_RESERVED_NAMES.test(name)) {
    name = `_${name}`;
  }

  if (name.length > MAX_FILENAME_LENGTH) {
    const dotIndex = name.lastIndexOf('.');
    const ext = dotIndex > 0 && name.length - dotIndex <= 16 ? name.slice(dotIndex) : '';
    const base = ext ? name.slice(0, dotIndex) : name;
    name = base.slice(0, Math.max(1, MAX_FILENAME_LENGTH - ext.length)) + ext;
  }

  return name;
}

/**
 * Build an RFC 6266 / RFC 5987 compliant Content-Disposition header value.
 * The ASCII fallback keeps old clients happy, while `filename*` carries the
 * correctly percent-encoded UTF-8 name so Chinese filenames are preserved by
 * every modern browser on Windows, macOS and Linux.
 */
export function contentDisposition(
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment'
): string {
  const safeName = sanitizeFilename(filename, 'download');
  let asciiFallback = safeName
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_\s.]+/, '')
    .trim();

  // If the name starts with non-ASCII characters (e.g. "测试.md") or has no
  // ASCII alphanumerics, use a stable ASCII name while keeping the extension;
  // modern browsers will prefer filename* anyway.
  if (/^[^\x20-\x7e]/.test(safeName) || !/[A-Za-z0-9]/.test(asciiFallback)) {
    const dotIndex = safeName.lastIndexOf('.');
    const ext =
      dotIndex > 0 && /^\.[A-Za-z0-9]{1,10}$/.test(safeName.slice(dotIndex))
        ? safeName.slice(dotIndex)
        : '';
    asciiFallback = `download${ext}`;
  }

  const encoded = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
