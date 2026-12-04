import type {
  PptxCanvasElement,
  PptxDeck,
  PptxFill,
  PptxLineEnd,
  PptxParagraph,
  PptxSlide,
  PptxStroke,
  PptxTextRun,
} from './pptx-parser';

export interface PptxRenderOptions {
  scale: number;
  stageBg: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeColor(color: string | undefined, fallback = 'transparent'): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z]{3,20}$/.test(trimmed)) return trimmed;
  return fallback;
}

function sanitizeDataImageUri(uri: string): string {
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/.test(uri)) {
    return uri;
  }
  return '';
}

function sanitizeFontFamily(font: string | undefined): string {
  if (!font) return 'system-ui, -apple-system, sans-serif';
  const clean = font.replace(/["';{}<>\\]/g, '').trim();
  return clean ? `'${clean}', system-ui, -apple-system, sans-serif` : 'system-ui, -apple-system, sans-serif';
}

function buildBoxTransform(rotDeg?: number, flipH?: boolean, flipV?: boolean): string {
  const parts: string[] = [];
  if (rotDeg) parts.push(`rotate(${rotDeg.toFixed(2)}deg)`);
  if (flipH) parts.push('scaleX(-1)');
  if (flipV) parts.push('scaleY(-1)');
  return parts.length > 0 ? `transform:${parts.join(' ')};` : '';
}

function buildFillCss(fill: PptxFill | undefined): string {
  if (!fill || fill.type === 'none') return 'background:transparent;';
  if (fill.type === 'solid') {
    return `background:${sanitizeColor(fill.color)};`;
  }
  if (fill.type === 'gradient') {
    const stops = fill.stops
      .map((s) => `${sanitizeColor(s.color)} ${s.pos.toFixed(1)}%`)
      .join(', ');
    return `background:linear-gradient(${fill.angleDeg.toFixed(1)}deg, ${stops});`;
  }
  if (fill.type === 'image') {
    const safeUri = sanitizeDataImageUri(fill.uri);
    if (safeUri) {
      return `background:url("${safeUri}") center/cover no-repeat;`;
    }
  }
  return 'background:transparent;';
}

function strokeDashArray(dash: PptxStroke['dash']): string {
  if (dash === 'dash') return '6,4';
  if (dash === 'dot') return '2,3';
  if (dash === 'dashDot') return '6,3,2,3';
  return '';
}

function buildBorderCss(side: string, stroke?: PptxStroke): string {
  if (!stroke) return '';
  const style =
    stroke.dash === 'dash' ? 'dashed' : stroke.dash === 'dot' ? 'dotted' : 'solid';
  return `border-${side}:${Math.max(0.5, stroke.widthPt).toFixed(2)}px ${style} ${sanitizeColor(stroke.color)};`;
}

function renderRunHtml(run: PptxTextRun): string {
  if (run.text === '\n') return '<br/>';
  const styles: string[] = [];
  if (run.fontSizePt) styles.push(`font-size:${run.fontSizePt.toFixed(1)}px`);
  if (run.bold) styles.push('font-weight:700');
  if (run.italic) styles.push('font-style:italic');
  const decors: string[] = [];
  if (run.underline) decors.push('underline');
  if (run.strike) decors.push('line-through');
  if (decors.length > 0) styles.push(`text-decoration:${decors.join(' ')}`);
  if (run.color) styles.push(`color:${sanitizeColor(run.color, '#111827')}`);
  if (run.fontFamily) styles.push(`font-family:${sanitizeFontFamily(run.fontFamily)}`);
  if (run.baseline === 'sup') styles.push('vertical-align:super;font-size:0.7em');
  if (run.baseline === 'sub') styles.push('vertical-align:sub;font-size:0.7em');

  return `<span style="${styles.join(';')}">${escapeHtml(run.text)}</span>`;
}

function formatAutoNum(format: string, num: number): string {
  if (format.startsWith('alphaLc')) {
    return `${String.fromCharCode(97 + ((num - 1) % 26))}.`;
  }
  if (format.startsWith('alphaUc')) {
    return `${String.fromCharCode(65 + ((num - 1) % 26))}.`;
  }
  return `${num}.`;
}

function renderParagraphsHtml(paragraphs: PptxParagraph[]): string {
  if (paragraphs.length === 0) return '';
  let autoNumCounter = 0;

  return paragraphs
    .map((p) => {
      const dir = p.rtl ? 'rtl' : 'ltr';
      const align = p.align ?? (p.rtl ? 'right' : 'left');
      const styles: string[] = [
        'margin:0',
        `text-align:${align}`,
        `line-height:${(p.lineHeight ?? 1.2).toFixed(2)}`,
      ];
      if (p.marLPt) {
        styles.push(p.rtl ? `margin-right:${p.marLPt.toFixed(1)}px` : `margin-left:${p.marLPt.toFixed(1)}px`);
      }
      if (p.indentPt) styles.push(`text-indent:${p.indentPt.toFixed(1)}px`);
      if (p.spcBefPt) styles.push(`margin-top:${p.spcBefPt.toFixed(1)}px`);
      if (p.spcAftPt) styles.push(`margin-bottom:${p.spcAftPt.toFixed(1)}px`);

      let bulletHtml = '';
      if (p.bullet?.type === 'char') {
        autoNumCounter = 0;
        const firstRun = p.runs[0];
        const bColor = firstRun?.color ? sanitizeColor(firstRun.color, '#111827') : '#111827';
        const bSize = firstRun?.fontSizePt ? `${firstRun.fontSizePt.toFixed(1)}px` : 'inherit';
        bulletHtml = `<span style="color:${bColor};font-size:${bSize};margin-inline-end:6px;">${escapeHtml(p.bullet.char)}</span>`;
      } else if (p.bullet?.type === 'autoNum') {
        autoNumCounter = autoNumCounter === 0 ? p.bullet.startAt : autoNumCounter + 1;
        const label = formatAutoNum(p.bullet.format, autoNumCounter);
        const firstRun = p.runs[0];
        const bColor = firstRun?.color ? sanitizeColor(firstRun.color, '#111827') : '#111827';
        const bSize = firstRun?.fontSizePt ? `${firstRun.fontSizePt.toFixed(1)}px` : 'inherit';
        bulletHtml = `<span style="color:${bColor};font-size:${bSize};margin-inline-end:6px;">${escapeHtml(label)}</span>`;
      } else {
        autoNumCounter = 0;
      }

      const runsHtml = p.runs.length > 0 ? p.runs.map(renderRunHtml).join('') : '&nbsp;';
      return `<p dir="${dir}" style="${styles.join(';')}">${bulletHtml}${runsHtml}</p>`;
    })
    .join('');
}

function buildShapeSvg(
  prstGeom: string,
  w: number,
  h: number,
  fill: PptxFill,
  stroke: PptxStroke | undefined,
  gradId: string,
): string {
  const sw = stroke ? Math.max(0.5, stroke.widthPt) : 0;
  const pad = sw / 2;
  const iw = Math.max(1, w - sw);
  const ih = Math.max(1, h - sw);

  let defs = '';
  let fillAttr = 'none';
  if (fill.type === 'solid') {
    fillAttr = sanitizeColor(fill.color);
  } else if (fill.type === 'gradient') {
    const rad = ((fill.angleDeg - 90) * Math.PI) / 180;
    const x1 = (50 - Math.cos(rad) * 50).toFixed(1);
    const y1 = (50 - Math.sin(rad) * 50).toFixed(1);
    const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
    const y2 = (50 + Math.sin(rad) * 50).toFixed(1);
    const stops = fill.stops
      .map((s) => `<stop offset="${s.pos.toFixed(1)}%" stop-color="${sanitizeColor(s.color)}"/>`)
      .join('');
    defs = `<defs><linearGradient id="${gradId}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">${stops}</linearGradient></defs>`;
    fillAttr = `url(#${gradId})`;
  }

  const strokeAttrs = stroke
    ? `stroke="${sanitizeColor(stroke.color)}" stroke-width="${sw.toFixed(2)}"${
        strokeDashArray(stroke.dash) ? ` stroke-dasharray="${strokeDashArray(stroke.dash)}"` : ''
      }`
    : 'stroke="none"';

  let geomTag = '';
  switch (prstGeom) {
    case 'ellipse':
      geomTag = `<ellipse cx="${(w / 2).toFixed(2)}" cy="${(h / 2).toFixed(2)}" rx="${(iw / 2).toFixed(2)}" ry="${(ih / 2).toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    case 'roundRect': {
      const r = Math.min(iw, ih) * 0.14;
      geomTag = `<rect x="${pad.toFixed(2)}" y="${pad.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" rx="${r.toFixed(2)}" ry="${r.toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    }
    case 'triangle':
      geomTag = `<polygon points="${(w / 2).toFixed(2)},${pad.toFixed(2)} ${(w - pad).toFixed(2)},${(h - pad).toFixed(2)} ${pad.toFixed(2)},${(h - pad).toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    case 'rtTriangle':
      geomTag = `<polygon points="${pad.toFixed(2)},${pad.toFixed(2)} ${(w - pad).toFixed(2)},${(h - pad).toFixed(2)} ${pad.toFixed(2)},${(h - pad).toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    case 'diamond':
      geomTag = `<polygon points="${(w / 2).toFixed(2)},${pad.toFixed(2)} ${(w - pad).toFixed(2)},${(h / 2).toFixed(2)} ${(w / 2).toFixed(2)},${(h - pad).toFixed(2)} ${pad.toFixed(2)},${(h / 2).toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    case 'rightArrow': {
      const headW = Math.min(iw * 0.38, ih * 0.65);
      const shaftTop = pad + ih * 0.25;
      const shaftBot = h - pad - ih * 0.25;
      const shaftEnd = w - pad - headW;
      geomTag = `<polygon points="${pad.toFixed(2)},${shaftTop.toFixed(2)} ${shaftEnd.toFixed(2)},${shaftTop.toFixed(2)} ${shaftEnd.toFixed(2)},${pad.toFixed(2)} ${(w - pad).toFixed(2)},${(h / 2).toFixed(2)} ${shaftEnd.toFixed(2)},${(h - pad).toFixed(2)} ${shaftEnd.toFixed(2)},${shaftBot.toFixed(2)} ${pad.toFixed(2)},${shaftBot.toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    }
    case 'leftArrow': {
      const headW = Math.min(iw * 0.38, ih * 0.65);
      const shaftTop = pad + ih * 0.25;
      const shaftBot = h - pad - ih * 0.25;
      const shaftStart = pad + headW;
      geomTag = `<polygon points="${pad.toFixed(2)},${(h / 2).toFixed(2)} ${shaftStart.toFixed(2)},${pad.toFixed(2)} ${shaftStart.toFixed(2)},${shaftTop.toFixed(2)} ${(w - pad).toFixed(2)},${shaftTop.toFixed(2)} ${(w - pad).toFixed(2)},${shaftBot.toFixed(2)} ${shaftStart.toFixed(2)},${shaftBot.toFixed(2)} ${shaftStart.toFixed(2)},${(h - pad).toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    }
    case 'upArrow': {
      const headH = Math.min(ih * 0.38, iw * 0.65);
      const shaftLeft = pad + iw * 0.25;
      const shaftRight = w - pad - iw * 0.25;
      const shaftTop = pad + headH;
      geomTag = `<polygon points="${(w / 2).toFixed(2)},${pad.toFixed(2)} ${(w - pad).toFixed(2)},${shaftTop.toFixed(2)} ${shaftRight.toFixed(2)},${shaftTop.toFixed(2)} ${shaftRight.toFixed(2)},${(h - pad).toFixed(2)} ${shaftLeft.toFixed(2)},${(h - pad).toFixed(2)} ${shaftLeft.toFixed(2)},${shaftTop.toFixed(2)} ${pad.toFixed(2)},${shaftTop.toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    }
    case 'downArrow': {
      const headH = Math.min(ih * 0.38, iw * 0.65);
      const shaftLeft = pad + iw * 0.25;
      const shaftRight = w - pad - iw * 0.25;
      const shaftBot = h - pad - headH;
      geomTag = `<polygon points="${shaftLeft.toFixed(2)},${pad.toFixed(2)} ${shaftRight.toFixed(2)},${pad.toFixed(2)} ${shaftRight.toFixed(2)},${shaftBot.toFixed(2)} ${(w - pad).toFixed(2)},${shaftBot.toFixed(2)} ${(w / 2).toFixed(2)},${(h - pad).toFixed(2)} ${pad.toFixed(2)},${shaftBot.toFixed(2)} ${shaftLeft.toFixed(2)},${shaftBot.toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
    }
    case 'line':
      geomTag = `<line x1="${pad.toFixed(2)}" y1="${(h / 2).toFixed(2)}" x2="${(w - pad).toFixed(2)}" y2="${(h / 2).toFixed(2)}" ${strokeAttrs}/>`;
      break;
    default:
      geomTag = `<rect x="${pad.toFixed(2)}" y="${pad.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" fill="${fillAttr}" ${strokeAttrs}/>`;
      break;
  }

  return `<svg width="100%" height="100%" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" preserveAspectRatio="none" style="position:absolute;inset:0;display:block;">${defs}${geomTag}</svg>`;
}

function buildConnectorMarker(id: string, endType: PptxLineEnd | undefined, color: string): string {
  if (!endType || endType === 'none') return '';
  if (endType === 'oval') {
    return `<marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6"><circle cx="5" cy="5" r="4" fill="${color}"/></marker>`;
  }
  return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${color}"/></marker>`;
}

function renderElementHtml(el: PptxCanvasElement, uid: string): string {
  if (el.kind === 'shape') {
    const transform = buildBoxTransform(el.rotDeg, el.flipH, el.flipV);
    const hasSvg = el.fill.type !== 'none' || Boolean(el.stroke);
    const svgHtml = hasSvg
      ? buildShapeSvg(el.prstGeom, el.wPt, el.hPt, el.fill, el.stroke, `g_${uid}`)
      : '';

    const anchor = el.bodyPr?.anchor ?? 'top';
    const justify =
      anchor === 'middle' ? 'center' : anchor === 'bottom' ? 'flex-end' : 'flex-start';
    const tIns = el.bodyPr?.tInsPt ?? 3.6;
    const rIns = el.bodyPr?.rInsPt ?? 7.2;
    const bIns = el.bodyPr?.bInsPt ?? 3.6;
    const lIns = el.bodyPr?.lInsPt ?? 7.2;

    const textHtml = el.paragraphs.length > 0
      ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:${justify};padding:${tIns.toFixed(1)}px ${rIns.toFixed(1)}px ${bIns.toFixed(1)}px ${lIns.toFixed(1)}px;box-sizing:border-box;overflow:hidden;word-wrap:break-word;">${renderParagraphsHtml(el.paragraphs)}</div>`
      : '';

    return `<div style="position:absolute;left:${el.xPt.toFixed(2)}px;top:${el.yPt.toFixed(2)}px;width:${el.wPt.toFixed(2)}px;height:${el.hPt.toFixed(2)}px;${transform}">${svgHtml}${textHtml}</div>`;
  }

  if (el.kind === 'image') {
    const safeUri = sanitizeDataImageUri(el.uri);
    if (!safeUri) return '';
    const transform = buildBoxTransform(el.rotDeg, el.flipH, el.flipV);
    const borderCss = el.stroke ? buildBorderCss('all', el.stroke).replace('border-all:', 'border:') : '';
    const altAttr = el.alt ? escapeHtml(el.alt) : 'Slide image';

    let imgTag: string;
    if (el.crop) {
      const visW = Math.max(1, 100 - el.crop.l - el.crop.r);
      const visH = Math.max(1, 100 - el.crop.t - el.crop.b);
      const wPct = ((100 * 100) / visW).toFixed(2);
      const hPct = ((100 * 100) / visH).toFixed(2);
      const leftPct = ((-el.crop.l * 100) / visW).toFixed(2);
      const topPct = ((-el.crop.t * 100) / visH).toFixed(2);
      imgTag = `<img src="${safeUri}" alt="${altAttr}" style="position:absolute;width:${wPct}%;height:${hPct}%;left:${leftPct}%;top:${topPct}%;object-fit:fill;display:block;"/>`;
    } else {
      imgTag = `<img src="${safeUri}" alt="${altAttr}" style="width:100%;height:100%;object-fit:fill;display:block;"/>`;
    }

    return `<div style="position:absolute;left:${el.xPt.toFixed(2)}px;top:${el.yPt.toFixed(2)}px;width:${el.wPt.toFixed(2)}px;height:${el.hPt.toFixed(2)}px;overflow:hidden;box-sizing:border-box;${borderCss}${transform}">${imgTag}</div>`;
  }

  if (el.kind === 'connector') {
    const stroke = el.stroke ?? { color: '#111827', widthPt: 1, dash: 'solid' };
    const color = sanitizeColor(stroke.color, '#111827');
    const pad = Math.max(8, stroke.widthPt * 3);
    const svgW = el.wPt + pad * 2;
    const svgH = el.hPt + pad * 2;
    const x1 = el.flipH ? pad + el.wPt : pad;
    const y1 = el.flipV ? pad + el.hPt : pad;
    const x2 = el.flipH ? pad : pad + el.wPt;
    const y2 = el.flipV ? pad : pad + el.hPt;
    const dash = strokeDashArray(stroke.dash);
    const headId = `mh_${uid}`;
    const tailId = `mt_${uid}`;
    const defs =
      buildConnectorMarker(headId, el.headEnd, color) +
      buildConnectorMarker(tailId, el.tailEnd, color);

    const markerStart = el.headEnd && el.headEnd !== 'none' ? ` marker-start="url(#${headId})"` : '';
    const markerEnd = el.tailEnd && el.tailEnd !== 'none' ? ` marker-end="url(#${tailId})"` : '';
    const rotCss = el.rotDeg ? `transform:rotate(${el.rotDeg.toFixed(2)}deg);` : '';

    return `<svg width="${svgW.toFixed(2)}" height="${svgH.toFixed(2)}" viewBox="0 0 ${svgW.toFixed(2)} ${svgH.toFixed(2)}" style="position:absolute;left:${(el.xPt - pad).toFixed(2)}px;top:${(el.yPt - pad).toFixed(2)}px;overflow:visible;pointer-events:none;${rotCss}">${defs ? `<defs>${defs}</defs>` : ''}<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${color}" stroke-width="${Math.max(0.75, stroke.widthPt).toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''}${markerStart}${markerEnd}/></svg>`;
  }

  // Table element
  const colGroup = el.colWidthsPt.length > 0
    ? `<colgroup>${el.colWidthsPt.map((w) => `<col style="width:${w.toFixed(2)}px"/>`).join('')}</colgroup>`
    : '';
  const rowsHtml = el.rows
    .map((row, rIdx) => {
      const h = el.rowHeightsPt[rIdx];
      const hCss = h ? `height:${h.toFixed(2)}px;` : '';
      const cellsHtml = row
        .map((cell) => {
          if (cell.merged) return '';
          const colSpanAttr = cell.colSpan && cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
          const rowSpanAttr = cell.rowSpan && cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '';
          const vAlign = cell.vAlign ?? 'top';
          const bgCss = cell.fill ? buildFillCss(cell.fill) : '';
          const borderCss = cell.borders
            ? buildBorderCss('top', cell.borders.top) +
              buildBorderCss('right', cell.borders.right) +
              buildBorderCss('bottom', cell.borders.bottom) +
              buildBorderCss('left', cell.borders.left)
            : 'border:0.5px solid rgba(0,0,0,0.2);';
          return `<td${colSpanAttr}${rowSpanAttr} style="padding:4px 6px;vertical-align:${vAlign};box-sizing:border-box;overflow:hidden;${bgCss}${borderCss}">${renderParagraphsHtml(cell.paragraphs)}</td>`;
        })
        .join('');
      return `<tr style="${hCss}">${cellsHtml}</tr>`;
    })
    .join('');

  return `<div style="position:absolute;left:${el.xPt.toFixed(2)}px;top:${el.yPt.toFixed(2)}px;width:${el.wPt.toFixed(2)}px;height:${el.hPt.toFixed(2)}px;overflow:hidden;"><table style="width:100%;height:100%;border-collapse:collapse;table-layout:fixed;">${colGroup}<tbody>${rowsHtml}</tbody></table></div>`;
}

function renderSlideStageHtml(
  deck: PptxDeck,
  slide: PptxSlide,
  scale: number,
): string {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const w = deck.slideWidthPt > 0 ? deck.slideWidthPt : 720;
  const h = deck.slideHeightPt > 0 ? deck.slideHeightPt : 405;
  const scaledW = (w * safeScale).toFixed(2);
  const scaledH = (h * safeScale).toFixed(2);

  const bgCss = buildFillCss(slide.background ?? { type: 'solid', color: '#FFFFFF' });
  const elementsHtml = slide.elements
    .map((el, idx) => renderElementHtml(el, `s${slide.index}_e${idx}`))
    .join('');

  return `<div class="slide-stage" style="width:${scaledW}px;height:${scaledH}px;"><div class="slide-canvas" style="width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;transform:scale(${safeScale.toFixed(4)});${bgCss}">${elementsHtml}</div></div>`;
}

function wrapHtmlDocument(bodyHtml: string, stageBg: string): string {
  const safeBg = sanitizeColor(stageBg, '#111827');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/>
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: ${safeBg};
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-text-size-adjust: 100%;
  }
  .deck-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 12px;
    box-sizing: border-box;
    min-height: 100vh;
  }
  .slide-stage {
    position: relative;
    overflow: hidden;
    border-radius: 6px;
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.24);
    flex-shrink: 0;
  }
  .slide-canvas {
    position: relative;
    transform-origin: top left;
    overflow: hidden;
  }
</style>
</head>
<body>
<div class="deck-wrap">${bodyHtml}</div>
</body>
</html>`;
}

/**
 * Builds self-contained, XSS-escaped HTML/CSS/SVG for a single slide canvas.
 */
export function buildPptxSlideHtml(
  deck: PptxDeck,
  slideIndex: number,
  options: PptxRenderOptions,
): string {
  const slide = deck.slides[slideIndex] ?? deck.slides[0];
  if (!slide) {
    return wrapHtmlDocument('', options.stageBg);
  }
  return wrapHtmlDocument(renderSlideStageHtml(deck, slide, options.scale), options.stageBg);
}

/**
 * Builds self-contained, XSS-escaped HTML/CSS/SVG for all slides stacked vertically.
 */
export function buildPptxDeckHtml(
  deck: PptxDeck,
  options: PptxRenderOptions,
): string {
  const slidesHtml = deck.slides
    .map((slide) => renderSlideStageHtml(deck, slide, options.scale))
    .join('');
  return wrapHtmlDocument(slidesHtml, options.stageBg);
}
