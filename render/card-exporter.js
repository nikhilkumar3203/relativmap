/**
 * Pure Canvas 2D vertical explainer PNG exporter (1080 x 1920).
 * Generates clean dark observatory comparison cards suitable for educational Shorts/notes.
 */

export async function renderVerticalCardBlob({
  title,
  subtitle,
  tierLabel,
  tierColor = '#2DD4BF',
  rows = [],
  footerNote = '',
  sourceText = '',
}) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Deep observatory gradient backdrop
  const grad = ctx.createRadialGradient(W * 0.5, H * 0.25, 60, W * 0.5, H * 0.45, 1100);
  grad.addColorStop(0, '#122036');
  grad.addColorStop(1, '#080B10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Outer reticle frame
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  // Subtle decorative orbital rings
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, 420, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.14)';
  ctx.beginPath();
  ctx.ellipse(W / 2, 420, 210, 74, -0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#2DD4BF';
  ctx.beginPath();
  ctx.arc(W / 2, 420, 12, 0, Math.PI * 2);
  ctx.fill();

  // Brand header
  ctx.fillStyle = '#2DD4BF';
  ctx.font = '700 32px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('RELATIVMAP', 100, 148);

  // Tier pill top-right
  ctx.font = '700 26px ui-monospace, monospace';
  const pillW = ctx.measureText(tierLabel).width + 52;
  ctx.strokeStyle = tierColor;
  ctx.lineWidth = 3;
  ctx.fillStyle = 'rgba(16, 22, 32, 0.9)';
  roundRect(ctx, W - 100 - pillW, 108, pillW, 56, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tierColor;
  ctx.textAlign = 'center';
  ctx.fillText(tierLabel, W - 100 - pillW / 2, 146);

  // Title & subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = '#E6EDF5';
  ctx.font = '700 62px system-ui, -apple-system, sans-serif';
  wrapText(ctx, title, 100, 720, W - 200, 74);

  ctx.fillStyle = '#9FB0C4';
  ctx.font = '500 34px system-ui, -apple-system, sans-serif';
  wrapText(ctx, subtitle, 100, 860, W - 200, 46);

  // Metric cards
  let y = 980;
  for (const row of rows.slice(0, 4)) {
    ctx.fillStyle = '#101620';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    roundRect(ctx, 100, y, W - 200, 152, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7A8CA3';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText(String(row.label).toUpperCase(), 138, y + 52);

    ctx.fillStyle = row.color || '#E6EDF5';
    ctx.font = '700 52px ui-monospace, monospace';
    ctx.fillText(String(row.value), 138, y + 118);
    y += 178;
  }

  // Footer disclaimer & citation
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(100, H - 190);
  ctx.lineTo(W - 100, H - 190);
  ctx.stroke();

  ctx.fillStyle = '#9FB0C4';
  ctx.font = '500 24px system-ui, sans-serif';
  wrapText(ctx, footerNote, 100, H - 142, W - 200, 32);
  ctx.fillStyle = '#7A8CA3';
  ctx.font = '600 22px ui-monospace, monospace';
  wrapText(ctx, sourceText, 100, H - 86, W - 200, 28);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed');
  return { blob, width: W, height: H, bytes: blob.size };
}

export async function exportVerticalCardPng(opts) {
  const { filename = 'relativmap-card.png', exporter = null } = opts;
  const rendered = await renderVerticalCardBlob(opts);
  if (typeof exporter === 'function') {
    const res = await exporter({
      blob: rendered.blob,
      filename,
      mimeType: 'image/png',
      title: opts.title || filename,
    });
    return { ...rendered, method: res.method };
  }
  const url = URL.createObjectURL(rendered.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body?.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return { ...rendered, method: 'download' };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}
