/**
 * Attachment validation, MIME normalization, HTML `accept` matching,
 * formatting helpers, and Open Mode handoff guards for PrismCanvas.
 *
 * Supports mixed image + universal document/file uploads with zero runtime dependencies.
 */

export const MAX_IMAGE_SIZE = 25 * 1024 * 1024; // 25 MB per image
export const MAX_DOCUMENT_SIZE = 50 * 1024 * 1024; // 50 MB per document / file
export const MAX_TOTAL_ATTACHMENT_SIZE = 100 * 1024 * 1024; // 100 MB combined
export const MAX_ATTACHMENT_COUNT = 10;
export const MAX_DOCUMENT_COUNT = 10;
export const MAX_API_INLINE_TEXT_SIZE = 200 * 1024; // 200 KB per plain-text file
export const MAX_OPEN_MODE_HANDOFF_BYTES = 4 * 1024 * 1024; // 4 MB safe storage.session budget

export const IMAGE_MIME_BY_EXTENSION = Object.freeze({
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.ico': 'image/x-icon'
});

// SVGs are uploaded as File attachments ('document' kind) rather than rendered inline via raw data:image/svg+xml
const NON_RASTER_IMAGE_MIMES = new Set(['image/svg+xml']);

// Only raw OS native binary executables are blocked; all Office, spreadsheet, archive, code, media & custom files are allowed.
const EXECUTABLE_BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.dll',
  '.sys',
  '.scr',
  '.com',
  '.pif',
  '.cpl'
]);

function docSpec(ext, mimeType, badge, badgeTone, isPlainText = false) {
  return Object.freeze({
    ext,
    mimeType,
    isPlainText,
    badge,
    badgeTone
  });
}

export const DOCUMENT_TYPE_REGISTRY = Object.freeze({
  // PDF
  '.pdf': docSpec('.pdf', 'application/pdf', 'PDF', 'pdf', false),

  // Spreadsheets (Excel, WPS, OpenDocument, Apple Numbers, CSV/TSV)
  '.xlsx': docSpec(
    '.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'XLSX',
    'xlsx',
    false
  ),
  '.xls': docSpec('.xls', 'application/vnd.ms-excel', 'XLS', 'xlsx', false),
  '.xlsm': docSpec('.xlsm', 'application/vnd.ms-excel.sheet.macroenabled.12', 'XLSM', 'xlsx', false),
  '.xlsb': docSpec('.xlsb', 'application/vnd.ms-excel.sheet.binary.macroenabled.12', 'XLSB', 'xlsx', false),
  '.ods': docSpec('.ods', 'application/vnd.oasis.opendocument.spreadsheet', 'ODS', 'xlsx', false),
  '.numbers': docSpec('.numbers', 'application/vnd.apple.numbers', 'NUM', 'xlsx', false),
  '.csv': docSpec('.csv', 'text/csv', 'CSV', 'csv', true),
  '.tsv': docSpec('.tsv', 'text/tab-separated-values', 'TSV', 'csv', true),

  // Word / Rich Text / E-books
  '.docx': docSpec(
    '.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'DOCX',
    'docx',
    false
  ),
  '.doc': docSpec('.doc', 'application/msword', 'DOC', 'docx', false),
  '.odt': docSpec('.odt', 'application/vnd.oasis.opendocument.text', 'ODT', 'docx', false),
  '.rtf': docSpec('.rtf', 'application/rtf', 'RTF', 'docx', false),
  '.pages': docSpec('.pages', 'application/vnd.apple.pages', 'PAGE', 'docx', false),
  '.epub': docSpec('.epub', 'application/epub+zip', 'EPUB', 'docx', false),

  // Presentations (PowerPoint, OpenDocument, Keynote)
  '.pptx': docSpec(
    '.pptx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'PPTX',
    'pptx',
    false
  ),
  '.ppt': docSpec('.ppt', 'application/vnd.ms-powerpoint', 'PPT', 'pptx', false),
  '.odp': docSpec('.odp', 'application/vnd.oasis.opendocument.presentation', 'ODP', 'pptx', false),
  '.key': docSpec('.key', 'application/vnd.apple.keynote', 'KEY', 'pptx', false),

  // Archives & Packages
  '.zip': docSpec('.zip', 'application/zip', 'ZIP', 'archive', false),
  '.rar': docSpec('.rar', 'application/vnd.rar', 'RAR', 'archive', false),
  '.7z': docSpec('.7z', 'application/x-7z-compressed', '7Z', 'archive', false),
  '.tar': docSpec('.tar', 'application/x-tar', 'TAR', 'archive', false),
  '.gz': docSpec('.gz', 'application/gzip', 'GZ', 'archive', false),
  '.tgz': docSpec('.tgz', 'application/gzip', 'TGZ', 'archive', false),
  '.bz2': docSpec('.bz2', 'application/x-bzip2', 'BZ2', 'archive', false),
  '.xz': docSpec('.xz', 'application/x-xz', 'XZ', 'archive', false),

  // Vector / Audio / Video Media
  '.svg': docSpec('.svg', 'image/svg+xml', 'SVG', 'media', true),
  '.mp3': docSpec('.mp3', 'audio/mpeg', 'MP3', 'media', false),
  '.wav': docSpec('.wav', 'audio/wav', 'WAV', 'media', false),
  '.m4a': docSpec('.m4a', 'audio/mp4', 'M4A', 'media', false),
  '.aac': docSpec('.aac', 'audio/aac', 'AAC', 'media', false),
  '.ogg': docSpec('.ogg', 'audio/ogg', 'OGG', 'media', false),
  '.flac': docSpec('.flac', 'audio/flac', 'FLAC', 'media', false),
  '.mp4': docSpec('.mp4', 'video/mp4', 'MP4', 'media', false),
  '.mov': docSpec('.mov', 'video/quicktime', 'MOV', 'media', false),
  '.webm': docSpec('.webm', 'video/webm', 'WEBM', 'media', false),
  '.mkv': docSpec('.mkv', 'video/x-matroska', 'MKV', 'media', false),
  '.avi': docSpec('.avi', 'video/x-msvideo', 'AVI', 'media', false),

  // Plain Text, Structured Data & Config
  '.txt': docSpec('.txt', 'text/plain', 'TXT', 'text', true),
  '.md': docSpec('.md', 'text/markdown', 'MD', 'text', true),
  '.markdown': docSpec('.markdown', 'text/markdown', 'MD', 'text', true),
  '.json': docSpec('.json', 'application/json', 'JSON', 'code', true),
  '.jsonl': docSpec('.jsonl', 'application/x-ndjson', 'JSONL', 'code', true),
  '.ndjson': docSpec('.ndjson', 'application/x-ndjson', 'JSONL', 'code', true),
  '.yaml': docSpec('.yaml', 'text/yaml', 'YAML', 'code', true),
  '.yml': docSpec('.yml', 'text/yaml', 'YAML', 'code', true),
  '.xml': docSpec('.xml', 'application/xml', 'XML', 'code', true),
  '.toml': docSpec('.toml', 'application/toml', 'TOML', 'code', true),
  '.ini': docSpec('.ini', 'text/plain', 'INI', 'text', true),
  '.cfg': docSpec('.cfg', 'text/plain', 'CFG', 'text', true),
  '.conf': docSpec('.conf', 'text/plain', 'CONF', 'text', true),
  '.env': docSpec('.env', 'text/plain', 'ENV', 'text', true),
  '.log': docSpec('.log', 'text/plain', 'LOG', 'text', true),

  // Source Code & Scripts
  '.html': docSpec('.html', 'text/html', 'HTML', 'code', true),
  '.htm': docSpec('.htm', 'text/html', 'HTML', 'code', true),
  '.xhtml': docSpec('.xhtml', 'application/xhtml+xml', 'XHTML', 'code', true),
  '.css': docSpec('.css', 'text/css', 'CSS', 'code', true),
  '.scss': docSpec('.scss', 'text/x-scss', 'SCSS', 'code', true),
  '.less': docSpec('.less', 'text/x-less', 'LESS', 'code', true),
  '.js': docSpec('.js', 'text/javascript', 'JS', 'code', true),
  '.mjs': docSpec('.mjs', 'text/javascript', 'MJS', 'code', true),
  '.cjs': docSpec('.cjs', 'text/javascript', 'CJS', 'code', true),
  '.jsx': docSpec('.jsx', 'text/jsx', 'JSX', 'code', true),
  '.ts': docSpec('.ts', 'text/typescript', 'TS', 'code', true),
  '.tsx': docSpec('.tsx', 'text/tsx', 'TSX', 'code', true),
  '.vue': docSpec('.vue', 'text/plain', 'VUE', 'code', true),
  '.svelte': docSpec('.svelte', 'text/plain', 'SVLT', 'code', true),
  '.py': docSpec('.py', 'text/x-python', 'PY', 'code', true),
  '.ipynb': docSpec('.ipynb', 'application/x-ipynb+json', 'IPYNB', 'code', true),
  '.sql': docSpec('.sql', 'application/sql', 'SQL', 'code', true),
  '.graphql': docSpec('.graphql', 'application/graphql', 'GQL', 'code', true),
  '.java': docSpec('.java', 'text/x-java-source', 'JAVA', 'code', true),
  '.kt': docSpec('.kt', 'text/x-kotlin', 'KT', 'code', true),
  '.swift': docSpec('.swift', 'text/x-swift', 'SWIFT', 'code', true),
  '.go': docSpec('.go', 'text/x-go', 'GO', 'code', true),
  '.rs': docSpec('.rs', 'text/x-rustsrc', 'RS', 'code', true),
  '.c': docSpec('.c', 'text/x-c', 'C', 'code', true),
  '.h': docSpec('.h', 'text/x-c', 'H', 'code', true),
  '.cpp': docSpec('.cpp', 'text/x-c++src', 'CPP', 'code', true),
  '.hpp': docSpec('.hpp', 'text/x-c++hdr', 'HPP', 'code', true),
  '.cs': docSpec('.cs', 'text/x-csharp', 'CS', 'code', true),
  '.php': docSpec('.php', 'text/x-php', 'PHP', 'code', true),
  '.rb': docSpec('.rb', 'text/x-ruby', 'RB', 'code', true),
  '.sh': docSpec('.sh', 'text/x-shellscript', 'SH', 'code', true),
  '.bash': docSpec('.bash', 'text/x-shellscript', 'BASH', 'code', true),
  '.zsh': docSpec('.zsh', 'text/x-shellscript', 'ZSH', 'code', true),
  '.ps1': docSpec('.ps1', 'text/plain', 'PS1', 'code', true),
  '.bat': docSpec('.bat', 'text/plain', 'BAT', 'code', true),
  '.cmd': docSpec('.cmd', 'text/plain', 'CMD', 'code', true),
  '.r': docSpec('.r', 'text/x-r', 'R', 'code', true),
  '.lua': docSpec('.lua', 'text/x-lua', 'LUA', 'code', true),
  '.dart': docSpec('.dart', 'text/x-dart', 'DART', 'code', true)
});

const MIME_TO_DOC_SPEC = (() => {
  const map = new Map();
  for (const spec of Object.values(DOCUMENT_TYPE_REGISTRY)) {
    if (!map.has(spec.mimeType)) {
      map.set(spec.mimeType, spec);
    }
  }
  // Common WPS Office / legacy Windows MIME aliases
  map.set('application/wps-office.xlsx', DOCUMENT_TYPE_REGISTRY['.xlsx']);
  map.set('application/kset', DOCUMENT_TYPE_REGISTRY['.xlsx']);
  map.set('application/wps-office.xls', DOCUMENT_TYPE_REGISTRY['.xls']);
  map.set('application/wps-office.docx', DOCUMENT_TYPE_REGISTRY['.docx']);
  map.set('application/kswps', DOCUMENT_TYPE_REGISTRY['.docx']);
  map.set('application/wps-office.doc', DOCUMENT_TYPE_REGISTRY['.doc']);
  map.set('application/wps-office.pptx', DOCUMENT_TYPE_REGISTRY['.pptx']);
  map.set('application/ksdps', DOCUMENT_TYPE_REGISTRY['.pptx']);
  map.set('application/wps-office.ppt', DOCUMENT_TYPE_REGISTRY['.ppt']);
  map.set('application/x-zip-compressed', DOCUMENT_TYPE_REGISTRY['.zip']);
  map.set('application/x-rar-compressed', DOCUMENT_TYPE_REGISTRY['.rar']);
  return map;
})();

export const SUPPORTED_DOCUMENT_EXTENSIONS = Object.freeze(Object.keys(DOCUMENT_TYPE_REGISTRY));
export const SUPPORTED_PLAIN_TEXT_EXTENSIONS = Object.freeze(
  SUPPORTED_DOCUMENT_EXTENSIONS.filter(ext => DOCUMENT_TYPE_REGISTRY[ext].isPlainText)
);

// Empty accept string lets macOS Finder & Windows Explorer select ALL file formats without graying out any file!
export const UNIFIED_FILE_INPUT_ACCEPT = '';

export const API_PANEL_FILE_INPUT_ACCEPT = [
  'image/*',
  ...SUPPORTED_PLAIN_TEXT_EXTENSIONS
].join(',');

/**
 * Strips MIME parameters (e.g. "; charset=utf-8") and normalizes case.
 *
 * @param {string} mimeType
 * @returns {string}
 */
export function normalizeMimeType(mimeType) {
  if (typeof mimeType !== 'string') {
    return '';
  }
  return mimeType.split(';')[0].trim().toLowerCase();
}

/**
 * Extracts lowercase extension with leading dot (e.g. ".xlsx"), or "" if none.
 *
 * @param {string} filename
 * @returns {string}
 */
export function getFileExtension(filename) {
  if (typeof filename !== 'string') {
    return '';
  }
  const trimmed = filename.trim();
  const baseName = trimmed.split(/[/\\]/).pop() || '';
  const dotIndex = baseName.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === baseName.length - 1) {
    return '';
  }
  return baseName.slice(dotIndex).toLowerCase();
}

function resolveAttachmentExtension(item) {
  if (typeof item?.ext === 'string' && /^\.[a-z0-9_-]+$/i.test(item.ext.trim())) {
    return item.ext.trim().toLowerCase();
  }
  return getFileExtension(item?.name || '');
}

/**
 * Normalizes an attachment's kind ('image' or 'document').
 *
 * @param {object} item
 * @returns {'image' | 'document'}
 */
export function normalizeAttachmentKind(item) {
  if (!item || typeof item !== 'object') {
    return 'document';
  }
  if (item.kind === 'image' || item.kind === 'document') {
    return item.kind;
  }
  const ext = getFileExtension(item.name || '');
  if (ext === '.svg') {
    return 'document';
  }
  const mime = normalizeMimeType(item.type || item.mimeType || '');
  if (mime.startsWith('image/') && !NON_RASTER_IMAGE_MIMES.has(mime)) {
    return 'image';
  }
  if (typeof item.dataUrl === 'string' && /^data:image\/(?!svg\+xml)/i.test(item.dataUrl)) {
    return 'image';
  }
  if (ext && Object.prototype.hasOwnProperty.call(IMAGE_MIME_BY_EXTENSION, ext)) {
    return 'image';
  }
  return 'document';
}

export function isImageAttachment(item) {
  return normalizeAttachmentKind(item) === 'image';
}

export function isDocumentAttachment(item) {
  return normalizeAttachmentKind(item) === 'document';
}

/**
 * Checks whether an attachment is a UTF-8/UTF-16 plain-text document.
 *
 * @param {object} item
 * @returns {boolean}
 */
export function isPlainTextDocument(item) {
  if (!item || typeof item !== 'object') {
    return false;
  }
  if (isImageAttachment(item)) {
    return false;
  }
  if (item.isPlainText === true) {
    return true;
  }
  if (item.isPlainText === false) {
    return false;
  }
  const ext = resolveAttachmentExtension(item);
  if (ext && Object.prototype.hasOwnProperty.call(DOCUMENT_TYPE_REGISTRY, ext)) {
    return DOCUMENT_TYPE_REGISTRY[ext].isPlainText;
  }
  const mime = normalizeMimeType(item.type || item.mimeType || '');
  return (
    mime.startsWith('text/') ||
    mime === 'application/csv' ||
    mime === 'application/json' ||
    mime === 'application/yaml' ||
    mime === 'application/x-yaml' ||
    mime === 'application/xml' ||
    mime === 'application/sql' ||
    mime === 'application/toml' ||
    mime === 'application/x-ndjson' ||
    mime === 'application/x-ipynb+json'
  );
}

function buildFallbackBadge(ext, rawMime) {
  if (ext && ext.length > 1) {
    return ext.slice(1, 5).toUpperCase();
  }
  if (rawMime.startsWith('audio/')) return 'AUD';
  if (rawMime.startsWith('video/')) return 'VID';
  if (rawMime.startsWith('text/')) return 'TXT';
  return 'FILE';
}

function inferBadgeToneFromMimeOrExt(ext, rawMime) {
  if (rawMime.startsWith('audio/') || rawMime.startsWith('video/')) return 'media';
  if (rawMime.includes('spreadsheet') || rawMime.includes('excel')) return 'xlsx';
  if (rawMime.includes('presentation') || rawMime.includes('powerpoint')) return 'pptx';
  if (rawMime.includes('word') || rawMime.includes('msword') || rawMime.includes('richtext')) return 'docx';
  if (rawMime.includes('pdf')) return 'pdf';
  if (rawMime.includes('zip') || rawMime.includes('compressed') || rawMime.includes('tar') || rawMime.includes('rar')) return 'archive';
  if (rawMime.includes('json') || rawMime.includes('xml') || rawMime.includes('javascript') || rawMime.includes('script')) return 'code';
  if (ext && /^\.(?:psd|ai|fig|sketch|xd|blend|stl|obj|glb|gltf)$/i.test(ext)) return 'media';
  return 'text';
}

/**
 * Synchronously classifies a File/file-like candidate by extension and MIME.
 * Accepts all raster images, all registered Office/code/archive/media formats,
 * and falls back cleanly to generic document upload for any non-executable file!
 *
 * @param {{ name?: string, type?: string, size?: number }} file
 * @returns {object}
 */
export function classifyAttachmentCandidate(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, errorCode: 'unsupported-type' };
  }

  const name = typeof file.name === 'string' ? file.name : '';
  const ext = getFileExtension(name);
  const rawMime = normalizeMimeType(file.type || '');

  if (EXECUTABLE_BLOCKED_EXTENSIONS.has(ext) || rawMime === 'application/x-msdownload' || rawMime === 'application/x-dosexec') {
    return { ok: false, errorCode: 'unsupported-type', ext, mimeType: rawMime };
  }

  // 1. Known document/file extension in registry (normalizes WPS Office / generic OS MIME to canonical IANA MIME!)
  if (ext && Object.prototype.hasOwnProperty.call(DOCUMENT_TYPE_REGISTRY, ext)) {
    const spec = DOCUMENT_TYPE_REGISTRY[ext];
    return {
      ok: true,
      kind: 'document',
      ext: spec.ext,
      mimeType: spec.mimeType,
      isPlainText: spec.isPlainText,
      badge: spec.badge,
      badgeTone: spec.badgeTone,
      magicBytes: null
    };
  }

  // 2. Raster image by MIME or extension (excluding image/svg+xml which is handled above as SVG document)
  if (rawMime.startsWith('image/') && !NON_RASTER_IMAGE_MIMES.has(rawMime)) {
    return {
      ok: true,
      kind: 'image',
      ext: ext || '',
      mimeType: rawMime,
      isPlainText: false,
      badge: 'IMG',
      badgeTone: 'image',
      magicBytes: null
    };
  }

  if (ext && Object.prototype.hasOwnProperty.call(IMAGE_MIME_BY_EXTENSION, ext)) {
    return {
      ok: true,
      kind: 'image',
      ext,
      mimeType: IMAGE_MIME_BY_EXTENSION[ext],
      isPlainText: false,
      badge: 'IMG',
      badgeTone: 'image',
      magicBytes: null
    };
  }

  // 3. Known MIME without extension (e.g. clipboard document paste)
  if (rawMime && MIME_TO_DOC_SPEC.has(rawMime)) {
    const spec = MIME_TO_DOC_SPEC.get(rawMime);
    return {
      ok: true,
      kind: 'document',
      ext: ext || spec.ext,
      mimeType: spec.mimeType,
      isPlainText: spec.isPlainText,
      badge: spec.badge,
      badgeTone: spec.badgeTone,
      magicBytes: null
    };
  }

  // 4. Universal fallback for any other legitimate attachment (.psd, .parquet, .sqlite, .xmind, .fig, custom data files, etc.)
  const isTextLike = rawMime.startsWith('text/');
  return {
    ok: true,
    kind: 'document',
    ext: ext || '',
    mimeType: rawMime || 'application/octet-stream',
    isPlainText: isTextLike,
    badge: buildFallbackBadge(ext, rawMime),
    badgeTone: inferBadgeToneFromMimeOrExt(ext, rawMime),
    magicBytes: null
  };
}

/**
 * Validates raw document bytes and extracts textContent for plain-text documents
 * (supporting both UTF-8 and Excel UTF-16LE/BE exports).
 *
 * @param {ArrayBuffer | Uint8Array} inputBytes
 * @param {object} classification - Output from classifyAttachmentCandidate.
 * @returns {{ ok: boolean, errorCode?: string, textContent?: string }}
 */
export function validateAttachmentBytes(inputBytes, classification) {
  if (!classification || !classification.ok) {
    return { ok: false, errorCode: 'unsupported-type' };
  }
  if (classification.kind === 'image') {
    return { ok: true };
  }

  const view = inputBytes instanceof Uint8Array
    ? inputBytes
    : inputBytes instanceof ArrayBuffer
      ? new Uint8Array(inputBytes)
      : ArrayBuffer.isView(inputBytes)
        ? new Uint8Array(inputBytes.buffer, inputBytes.byteOffset, inputBytes.byteLength)
        : null;

  if (!view) {
    return { ok: false, errorCode: 'invalid-file-content' };
  }

  if (classification.isPlainText) {
    try {
      // Support UTF-16LE (FF FE) and UTF-16BE (FE FF) exported by Excel "Unicode Text (.txt/.csv/.tsv)"
      if (view.byteLength >= 2 && view[0] === 0xff && view[1] === 0xfe) {
        const textContent = new TextDecoder('utf-16le', { fatal: false }).decode(view.subarray(2));
        return { ok: true, textContent };
      }
      if (view.byteLength >= 2 && view[0] === 0xfe && view[1] === 0xff) {
        const textContent = new TextDecoder('utf-16be', { fatal: false }).decode(view.subarray(2));
        return { ok: true, textContent };
      }

      // If a file with a text extension actually contains binary bytes (e.g. NUL bytes without UTF-16 BOM),
      // still allow uploading it as a binary file rather than rejecting the user's file!
      const probeLen = Math.min(view.byteLength, 32768);
      let hasNullByte = false;
      for (let i = 0; i < probeLen; i += 1) {
        if (view[i] === 0x00) {
          hasNullByte = true;
          break;
        }
      }
      if (hasNullByte) {
        return { ok: true };
      }

      const decoder = new TextDecoder('utf-8', { fatal: false });
      const textContent = decoder.decode(view);
      return { ok: true, textContent };
    } catch {
      return { ok: true };
    }
  }

  return { ok: true };
}

/**
 * Estimates byte size of an attachment item (from size, ArrayBuffer, or dataUrl).
 *
 * @param {object} item
 * @returns {number}
 */
export function estimateAttachmentBytes(item) {
  if (!item || typeof item !== 'object') {
    return 0;
  }
  if (typeof item.size === 'number' && Number.isFinite(item.size) && item.size >= 0) {
    return item.size;
  }
  if (item.bytes instanceof ArrayBuffer) {
    return item.bytes.byteLength;
  }
  if (ArrayBuffer.isView(item.bytes)) {
    return item.bytes.byteLength;
  }
  if (typeof item.dataUrl === 'string') {
    const commaIdx = item.dataUrl.indexOf(',');
    if (commaIdx !== -1) {
      const base64Len = item.dataUrl.length - commaIdx - 1;
      return Math.floor((base64Len * 3) / 4);
    }
    return item.dataUrl.length;
  }
  if (typeof item.textContent === 'string') {
    return new TextEncoder().encode(item.textContent).byteLength;
  }
  return 0;
}

async function readFileAsArrayBuffer(file) {
  if (typeof file.arrayBuffer === 'function') {
    return await file.arrayBuffer();
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Full async validation of a candidate File against format, count, size, and content guardrails.
 *
 * @param {File} file
 * @param {Array<object>} [existingAttachments=[]]
 * @param {object} [options={}]
 * @returns {Promise<object>}
 */
export async function validateAttachmentFile(file, existingAttachments = [], options = {}) {
  const maxImageSize = options.maxImageSize ?? MAX_IMAGE_SIZE;
  const maxDocumentSize = options.maxDocumentSize ?? MAX_DOCUMENT_SIZE;
  const maxTotalSize = options.maxTotalSize ?? MAX_TOTAL_ATTACHMENT_SIZE;
  const maxCount = options.maxCount ?? MAX_ATTACHMENT_COUNT;
  const maxDocumentCount = options.maxDocumentCount ?? MAX_DOCUMENT_COUNT;

  const classification = classifyAttachmentCandidate(file);
  if (!classification.ok) {
    return classification;
  }

  const existing = Array.isArray(existingAttachments) ? existingAttachments : [];
  if (existing.length >= maxCount) {
    return { ok: false, errorCode: 'max-count', maxCount };
  }

  if (classification.kind === 'document') {
    const currentDocumentCount = existing.filter(isDocumentAttachment).length;
    if (currentDocumentCount >= maxDocumentCount) {
      return { ok: false, errorCode: 'max-document-count', maxDocumentCount };
    }
  }

  const size = typeof file.size === 'number' && Number.isFinite(file.size) ? file.size : 0;
  if (classification.kind === 'image' && size > maxImageSize) {
    return { ok: false, errorCode: 'image-too-large', maxSize: maxImageSize, size };
  }
  if (classification.kind === 'document' && size > maxDocumentSize) {
    return { ok: false, errorCode: 'document-too-large', maxSize: maxDocumentSize, size };
  }

  const existingBytes = existing.reduce((sum, item) => sum + estimateAttachmentBytes(item), 0);
  if (existingBytes + size > maxTotalSize) {
    return {
      ok: false,
      errorCode: 'total-size-exceeded',
      maxTotalSize,
      totalSize: existingBytes + size
    };
  }

  if (classification.kind === 'document') {
    const bytes = await readFileAsArrayBuffer(file);
    const contentCheck = validateAttachmentBytes(bytes, classification);
    if (!contentCheck.ok) {
      return {
        ok: false,
        errorCode: contentCheck.errorCode || 'invalid-file-content',
        ext: classification.ext,
        mimeType: classification.mimeType
      };
    }

    const hasDecodedText = typeof contentCheck.textContent === 'string';
    return {
      ok: true,
      kind: 'document',
      ext: classification.ext,
      mimeType: classification.mimeType,
      isPlainText: Boolean(classification.isPlainText && hasDecodedText),
      badge: classification.badge,
      badgeTone: classification.badgeTone,
      size: bytes.byteLength,
      bytes,
      ...(hasDecodedText ? { textContent: contentCheck.textContent } : {})
    };
  }

  return {
    ok: true,
    kind: 'image',
    ext: classification.ext,
    mimeType: classification.mimeType,
    isPlainText: false,
    badge: classification.badge,
    badgeTone: classification.badgeTone,
    size
  };
}

/**
 * Formats byte count into a human-readable compact string (e.g. "18 KB", "2.4 MB").
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B';
  }
  if (value < 1024) {
    return `${Math.round(value)} B`;
  }
  const kb = value / 1024;
  if (kb < 1024) {
    return kb < 10 ? `${kb.toFixed(1).replace(/\.0$/, '')} KB` : `${Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace(/\.0$/, '')} MB`;
}

/**
 * Returns badge label and tone for a document attachment.
 *
 * @param {object} attachment
 * @returns {{ label: string, tone: string }}
 */
export function getAttachmentBadge(attachment) {
  if (attachment?.badge && attachment?.badgeTone) {
    return { label: attachment.badge, tone: attachment.badgeTone };
  }
  const ext = resolveAttachmentExtension(attachment);
  if (ext && Object.prototype.hasOwnProperty.call(DOCUMENT_TYPE_REGISTRY, ext)) {
    const spec = DOCUMENT_TYPE_REGISTRY[ext];
    return { label: spec.badge, tone: spec.badgeTone };
  }
  const mime = normalizeMimeType(attachment?.type || attachment?.mimeType || '');
  if (mime && MIME_TO_DOC_SPEC.has(mime)) {
    const spec = MIME_TO_DOC_SPEC.get(mime);
    return { label: spec.badge, tone: spec.badgeTone };
  }
  return {
    label: buildFallbackBadge(ext, mime),
    tone: inferBadgeToneFromMimeOrExt(ext, mime)
  };
}

/**
 * Standard HTML `<input type="file" accept="...">` matching algorithm.
 *
 * @param {HTMLInputElement | string | null | undefined} inputOrAccept
 * @param {{ name?: string, type?: string, mimeType?: string, ext?: string }} fileOrMeta
 * @returns {boolean}
 */
export function matchesInputAccept(inputOrAccept, fileOrMeta) {
  if (inputOrAccept === null || inputOrAccept === undefined || !fileOrMeta) {
    return false;
  }

  let acceptAttr = '';
  if (typeof inputOrAccept === 'string') {
    acceptAttr = inputOrAccept;
  } else if (typeof inputOrAccept === 'object') {
    if (typeof inputOrAccept.getAttribute === 'function') {
      acceptAttr = inputOrAccept.getAttribute('accept') ?? inputOrAccept.accept ?? '';
    } else {
      acceptAttr = inputOrAccept.accept ?? '';
    }
  }

  const trimmedAccept = String(acceptAttr || '').trim();
  if (!trimmedAccept) {
    return true;
  }

  const fileName = typeof fileOrMeta.name === 'string' ? fileOrMeta.name : '';
  const fileExt = (
    typeof fileOrMeta.ext === 'string' && fileOrMeta.ext.startsWith('.')
      ? fileOrMeta.ext.toLowerCase()
      : getFileExtension(fileName)
  );

  let fileMime = normalizeMimeType(fileOrMeta.type || fileOrMeta.mimeType || '');
  if (!fileMime && fileExt) {
    if (Object.prototype.hasOwnProperty.call(DOCUMENT_TYPE_REGISTRY, fileExt)) {
      fileMime = DOCUMENT_TYPE_REGISTRY[fileExt].mimeType;
    } else if (Object.prototype.hasOwnProperty.call(IMAGE_MIME_BY_EXTENSION, fileExt)) {
      fileMime = IMAGE_MIME_BY_EXTENSION[fileExt];
    }
  }

  const tokens = trimmedAccept
    .split(',')
    .map(token => token.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    return true;
  }

  for (const token of tokens) {
    if (token === '*/*' || token === '*') {
      return true;
    }
    if (token.startsWith('.')) {
      if (fileExt && fileExt === token) {
        return true;
      }
      if (!fileExt && fileMime) {
        const spec = DOCUMENT_TYPE_REGISTRY[token];
        if (spec && spec.mimeType === fileMime) {
          return true;
        }
        const imgMime = IMAGE_MIME_BY_EXTENSION[token];
        if (imgMime && imgMime === fileMime) {
          return true;
        }
      }
      continue;
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1);
      if (fileMime && fileMime.startsWith(prefix)) {
        return true;
      }
      continue;
    }
    const normalizedToken = normalizeMimeType(token);
    if (normalizedToken && fileMime && fileMime === normalizedToken) {
      return true;
    }
  }

  return false;
}

/**
 * Formats a plain-text document into a structured fenced context block for Custom API prompts.
 *
 * @param {{ name?: string, ext?: string, type?: string }} attachment
 * @param {string} textContent
 * @param {number} [maxBytes=MAX_API_INLINE_TEXT_SIZE]
 * @returns {{ text: string, truncated: boolean }}
 */
export function formatInlineTextDocumentBlock(attachment, textContent, maxBytes = MAX_API_INLINE_TEXT_SIZE) {
  const safeName = typeof attachment?.name === 'string' && attachment.name.trim()
    ? attachment.name.trim()
    : 'document.txt';
  const raw = typeof textContent === 'string' ? textContent : '';
  const encoder = new TextEncoder();
  const encoded = encoder.encode(raw);
  let body = raw;
  let truncated = false;

  if (encoded.byteLength > maxBytes) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    body = decoder.decode(encoded.subarray(0, maxBytes));
    truncated = true;
  }

  let fence = '```';
  const matches = body.match(/`{3,}/g);
  if (matches) {
    const maxRun = Math.max(...matches.map(run => run.length));
    fence = '`'.repeat(maxRun + 1);
  }

  const ext = resolveAttachmentExtension({ ext: attachment?.ext, name: safeName }).replace(/^\./, '');
  const langTag = /^[a-z0-9_-]{1,12}$/i.test(ext) ? ext : 'text';
  const header = `[Attached file: ${safeName}${truncated ? ' (truncated to 200 KB)' : ''}]`;
  return {
    text: `${header}\n${fence}${langTag}\n${body}\n${fence}`,
    truncated
  };
}

/**
 * Filters and serializes attachments safely for chrome.storage.session handoff during Open Mode switch.
 *
 * @param {Array<object>} attachments
 * @param {number} [maxTotalBytes=MAX_OPEN_MODE_HANDOFF_BYTES]
 * @returns {{ preservedImages: Array<object>, preservedAttachments: Array<object>, omittedCount: number, omittedNames: Array<string> }}
 */
export function prepareAttachmentsForOpenModeHandoff(attachments = [], maxTotalBytes = MAX_OPEN_MODE_HANDOFF_BYTES) {
  const list = Array.isArray(attachments) ? attachments : [];
  const preservedImages = [];
  const preservedAttachments = [];
  const omittedNames = [];
  let accumulatedBytes = 0;

  for (const item of list) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const kind = normalizeAttachmentKind(item);

    if (kind === 'image' && typeof item.dataUrl === 'string' && item.dataUrl.length > 0) {
      const serializedBytes = item.dataUrl.length;
      if (accumulatedBytes + serializedBytes <= maxTotalBytes) {
        const cleanImage = {
          id: item.id,
          kind: 'image',
          name: item.name,
          type: item.type,
          ext: item.ext || getFileExtension(item.name || ''),
          size: estimateAttachmentBytes(item),
          dataUrl: item.dataUrl
        };
        preservedImages.push(cleanImage);
        preservedAttachments.push(cleanImage);
        accumulatedBytes += serializedBytes;
      } else {
        omittedNames.push(item.name || 'image');
      }
      continue;
    }

    if (
      kind === 'document' &&
      isPlainTextDocument(item) &&
      typeof item.textContent === 'string'
    ) {
      const textBytes = new TextEncoder().encode(item.textContent).byteLength;
      if (textBytes <= MAX_API_INLINE_TEXT_SIZE && accumulatedBytes + textBytes <= maxTotalBytes) {
        const badge = getAttachmentBadge(item);
        preservedAttachments.push({
          id: item.id,
          kind: 'document',
          name: item.name,
          type: item.type,
          ext: item.ext || getFileExtension(item.name || ''),
          size: textBytes,
          isPlainText: true,
          badge: badge.label,
          badgeTone: badge.tone,
          textContent: item.textContent
        });
        accumulatedBytes += textBytes;
        continue;
      }
    }

    omittedNames.push(item.name || 'document');
  }

  return {
    preservedImages,
    preservedAttachments,
    omittedCount: omittedNames.length,
    omittedNames
  };
}
