/**
 * Hardened offline file export helper for desktop browsers, Android Chrome PWAs,
 * and Capacitor Android APK WebViews (zero third-party dependencies).
 *
 * Strategy:
 * - Capacitor native with Filesystem+Share plugins -> write to cache & open native share sheet
 * - Web Share Level 2 (when requested or inside plugin-less native WebView) -> navigator.share({ files })
 * - Plugin-less Capacitor WebView without Web Share -> interactive preview/copy dialog (avoids silent <a download> failure)
 * - Standard browsers/PWAs -> <a download> appended to DOM with delayed URL.revokeObjectURL (3000 ms)
 */

import { escapeHtml } from './badges.js';

const REVOKE_DELAY_MS = 3000;

export function detectExportCapabilities(win = globalThis.window, nav = globalThis.navigator) {
  const cap = win?.Capacitor;
  const isCapacitorNative = Boolean(
    cap && (typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : cap.isNative === true),
  );
  const plugins = cap?.Plugins ?? {};
  const hasCapacitorShareFs = Boolean(
    isCapacitorNative &&
      typeof plugins.Filesystem?.writeFile === 'function' &&
      typeof plugins.Share?.share === 'function',
  );
  const hasWebShare = Boolean(nav && typeof nav.share === 'function');
  const hasWebShareFiles = Boolean(hasWebShare && typeof nav.canShare === 'function' && typeof File === 'function');
  return Object.freeze({
    isCapacitorNative,
    hasCapacitorShareFs,
    hasWebShare,
    hasWebShareFiles,
  });
}

export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function triggerDelayedDownload({ blob, filename, doc = globalThis.document, urlApi = globalThis.URL, delayMs = REVOKE_DELAY_MS }) {
  const url = urlApi.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  doc.body?.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    try {
      urlApi.revokeObjectURL(url);
    } catch {
      // Ignore already-revoked object URLs
    }
  }, delayMs);
}

export async function exportBlobFile({
  blob,
  filename,
  mimeType = blob?.type || 'application/octet-stream',
  title = filename,
  textContent = null,
  preferShare = false,
  preferPreview = false,
  onPreview = null,
  win = globalThis.window,
  nav = globalThis.navigator,
  doc = globalThis.document,
  urlApi = globalThis.URL,
}) {
  if (!blob) throw new Error('Nothing to export');

  if (preferPreview && typeof onPreview === 'function') {
    onPreview({ blob, filename, mimeType, title, textContent });
    return { method: 'preview', filename, bytes: blob.size };
  }

  const caps = detectExportCapabilities(win, nav);

  // 1) Capacitor native Share + Filesystem (when installed in APK build)
  if (caps.hasCapacitorShareFs) {
    const { Filesystem, Share } = win.Capacitor.Plugins;
    const base64Data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: 'CACHE',
    });
    await Share.share({
      title,
      url: written.uri,
      dialogTitle: `Save or share ${filename}`,
    });
    return { method: 'capacitor-share', filename, bytes: blob.size };
  }

  // 2) Web Share Level 2 (used on explicit Share tap, or inside plugin-less Android WebView)
  if ((preferShare || caps.isCapacitorNative) && caps.hasWebShareFiles) {
    const file = new File([blob], filename, { type: mimeType });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ title, files: [file] });
        return { method: 'web-share', filename, bytes: blob.size };
      } catch (err) {
        if (err?.name === 'AbortError') {
          return { method: 'cancelled', filename, bytes: blob.size };
        }
        // Fall through to preview/download on unexpected Web Share failures
      }
    }
  }

  // 3) Plugin-less Capacitor WebView where <a download> silently drops blob downloads
  if ((caps.isCapacitorNative || preferShare) && typeof onPreview === 'function') {
    onPreview({ blob, filename, mimeType, title, textContent });
    return { method: 'preview', filename, bytes: blob.size };
  }

  // 4) Standard browser / PWA download with delayed revokeObjectURL for Android Chrome safety
  try {
    triggerDelayedDownload({ blob, filename, doc, urlApi });
    return { method: 'download', filename, bytes: blob.size };
  } catch {
    if (typeof onPreview === 'function') {
      onPreview({ blob, filename, mimeType, title, textContent });
      return { method: 'preview', filename, bytes: blob.size };
    }
    throw new Error(`Unable to export ${filename}`);
  }
}

export function createExportDialogController(dialogEl, { toast }) {
  const titleEl = dialogEl.querySelector('#export-title');
  const closeBtn = dialogEl.querySelector('#export-close-btn');
  const bodyEl = dialogEl.querySelector('#export-body');
  const guideEl = dialogEl.querySelector('#export-guide');
  const shareBtn = dialogEl.querySelector('#export-share-btn');
  const downloadBtn = dialogEl.querySelector('#export-download-btn');
  const copyBtn = dialogEl.querySelector('#export-copy-btn');

  let activePayload = null;
  let activeImgUrl = null;

  function cleanupUrl() {
    if (activeImgUrl) {
      URL.revokeObjectURL(activeImgUrl);
      activeImgUrl = null;
    }
  }

  closeBtn.addEventListener('click', () => dialogEl.close());
  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) dialogEl.close();
  });
  dialogEl.addEventListener('close', () => {
    cleanupUrl();
    activePayload = null;
  });

  shareBtn.addEventListener('click', async () => {
    if (!activePayload) return;
    const res = await exportBlobFile({
      ...activePayload,
      preferShare: true,
      onPreview: null,
    });
    if (res.method === 'capacitor-share' || res.method === 'web-share') {
      toast?.('Opened share sheet');
    } else if (res.method === 'download') {
      toast?.(`Downloaded ${activePayload.filename}`);
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (!activePayload) return;
    try {
      triggerDelayedDownload({ blob: activePayload.blob, filename: activePayload.filename });
      toast?.(`Downloaded ${activePayload.filename}`);
    } catch {
      toast?.('Direct download blocked — use Share or long-press/Copy.');
    }
  });

  copyBtn.addEventListener('click', async () => {
    if (!activePayload?.textContent) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(activePayload.textContent);
        toast?.('Copied JSON to clipboard');
        return;
      }
    } catch {
      // Fallback below
    }
    const ta = bodyEl.querySelector('textarea');
    if (ta) {
      ta.focus();
      ta.select();
      const ok = document.execCommand?.('copy');
      toast?.(ok ? 'Copied JSON to clipboard' : 'Text selected — tap Copy');
    }
  });

  function openPreview(payload) {
    cleanupUrl();
    activePayload = payload;
    const { blob, filename, mimeType, title, textContent } = payload;
    const isImage = mimeType.startsWith('image/');
    const caps = detectExportCapabilities();

    titleEl.textContent = title || filename;
    guideEl.innerHTML = isImage
      ? '<li><strong>Android APK / Phone tip:</strong> tap <strong>Share</strong> to save to Gallery/Drive, or long-press the card preview to save directly.</li><li><strong>Browser:</strong> tap <strong>Download</strong> for the full 1080&times;1920 PNG.</li>'
      : '<li><strong>Backup safely:</strong> tap <strong>Copy JSON</strong> or <strong>Share</strong> so backups never get dropped by restricted Android WebViews.</li>';

    const kb = (blob.size / 1024).toFixed(1);
    if (isImage) {
      activeImgUrl = URL.createObjectURL(blob);
      bodyEl.innerHTML = `
        <div class="muted-note mono" style="margin-bottom:6px;">${escapeHtml(filename)} · ${escapeHtml(kb)} KB</div>
        <img class="export-preview-img" src="${activeImgUrl}" alt="${escapeHtml(title || filename)}" />
      `;
      copyBtn.style.display = 'none';
    } else {
      bodyEl.innerHTML = `
        <div class="muted-note mono" style="margin-bottom:6px;">${escapeHtml(filename)} · ${escapeHtml(kb)} KB</div>
        <textarea class="export-preview-text mono" readonly rows="9" aria-label="Exported JSON text">${escapeHtml(textContent || '')}</textarea>
      `;
      copyBtn.style.display = textContent ? 'inline-flex' : 'none';
    }

    shareBtn.style.display = caps.hasCapacitorShareFs || caps.hasWebShareFiles ? 'inline-flex' : 'none';
    downloadBtn.style.display = caps.isCapacitorNative ? 'none' : 'inline-flex';
    dialogEl.showModal();
  }

  async function exportFile(opts) {
    return exportBlobFile({
      ...opts,
      onPreview: openPreview,
    });
  }

  return { openPreview, exportFile };
}
