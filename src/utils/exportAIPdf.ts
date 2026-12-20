import {
  type BlockNode,
  type InlineNode,
  type MathNode,
  parseRichMarkdown,
} from './richMath';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mathNodesToHtml(nodes: MathNode[], isScript = false): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.value);

        case 'var':
          return `<span class="m-var">${escapeHtml(node.value)}</span>`;

        case 'roman':
          return `<span class="m-roman">${escapeHtml(node.value)}</span>`;

        case 'symbol':
          return `<span class="m-sym">${escapeHtml(node.value)}</span>`;

        case 'op': {
          const tight =
            isScript && (node.value === '−' || node.value === '+' || node.value === '±');
          return `<span class="${tight ? 'm-op-tight' : 'm-op'}">${escapeHtml(node.value)}</span>`;
        }

        case 'delim':
          return `<span class="m-delim">${escapeHtml(node.value)}</span>`;

        case 'space':
          return `<span class="m-sp-${node.size}"></span>`;

        case 'frac':
          return `<span class="m-frac${isScript ? ' m-frac-sm' : ''}"><span class="m-num">${mathNodesToHtml(node.num, true)}</span><span class="m-den">${mathNodesToHtml(node.den, true)}</span></span>`;

        case 'sqrt': {
          const idx = node.index
            ? `<sup class="m-sqrt-idx">${mathNodesToHtml(node.index, true)}</sup>`
            : '';
          return `<span class="m-sqrt">${idx}<span class="m-rad">√</span><span class="m-rad-body">${mathNodesToHtml(node.body, isScript)}</span></span>`;
        }

        case 'script': {
          const base = mathNodesToHtml(node.base, isScript);
          if (node.sub && node.sup) {
            return `<span class="m-script">${base}<span class="m-subsup"><span>${mathNodesToHtml(node.sup, true)}</span><span>${mathNodesToHtml(node.sub, true)}</span></span></span>`;
          }
          if (node.sup) {
            return `<span class="m-script">${base}<sup class="m-sup">${mathNodesToHtml(node.sup, true)}</sup></span>`;
          }
          if (node.sub) {
            return `<span class="m-script">${base}<sub class="m-sub">${mathNodesToHtml(node.sub, true)}</sub></span>`;
          }
          return base;
        }

        case 'accent': {
          if (node.kind === 'overline' || node.kind === 'bar') {
            return `<span class="m-bar">${mathNodesToHtml(node.body, isScript)}</span>`;
          }
          const mark = node.kind === 'vec' ? '→' : node.kind === 'hat' ? '^' : '˙';
          return `<span class="m-accent"><span class="m-acc-mark">${mark}</span><span>${mathNodesToHtml(node.body, isScript)}</span></span>`;
        }

        case 'bold':
          return `<strong class="m-bold">${mathNodesToHtml(node.children, isScript)}</strong>`;

        case 'group':
          return mathNodesToHtml(node.children, isScript);
      }
    })
    .join('');
}

function inlineNodesToHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.value);
        case 'strong':
          return `<strong>${inlineNodesToHtml(node.children)}</strong>`;
        case 'em':
          return `<em>${inlineNodesToHtml(node.children)}</em>`;
        case 'code':
          return `<code>${escapeHtml(node.value)}</code>`;
        case 'inline_math':
          return `<span class="m-inline">${mathNodesToHtml(node.nodes)}</span>`;
        case 'br':
          return '<br />';
      }
    })
    .join('');
}

function blocksToHtml(blocks: BlockNode[]): string {
  return blocks
    .map((block, idx) => {
      const hasPrev = idx > 0;
      switch (block.type) {
        case 'hr':
          return '<hr class="ai-hr" />';

        case 'heading': {
          const divider = block.isQuestionHeading && hasPrev ? ' ai-q-divider' : '';
          const badge = block.isQuestionHeading
            ? `<span class="ai-q-badge">${inlineNodesToHtml(block.children)}</span>`
            : inlineNodesToHtml(block.children);
          const tag = block.level === 1 ? 'h2' : 'h3';
          return `<div class="ai-heading-wrap${divider}"><${tag} class="ai-h${block.level}">${badge}</${tag}></div>`;
        }

        case 'display_math':
          return `<div class="m-display">${mathNodesToHtml(block.nodes)}</div>`;

        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul';
          const items = block.items
            .map((item) => {
              const sub =
                item.subItems.length > 0
                  ? `<ul class="ai-sublist">${item.subItems
                      .map((s) => `<li>${inlineNodesToHtml(s)}</li>`)
                      .join('')}</ul>`
                  : '';
              return `<li>${inlineNodesToHtml(item.children)}${sub}</li>`;
            })
            .join('');
          return `<${tag} class="ai-list">${items}</${tag}>`;
        }

        case 'paragraph':
          return `<p class="ai-p">${inlineNodesToHtml(block.children)}</p>`;
      }
    })
    .join('\n');
}

function buildPrintableDocumentHtml(
  title: string,
  markdown: string,
  documentTitle?: string
): string {
  const blocks = parseRichMarkdown(markdown);
  const bodyHtml = blocksToHtml(blocks);
  const safeTitle = escapeHtml(title);
  const safeDocTitle = escapeHtml(documentTitle || `Sheetline AI — ${title}`);
  const dateLabel = escapeHtml(
    new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  );

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${safeDocTitle}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Sinhala:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <style>
      @page {
        size: A4 portrait;
        margin: 16mm 18mm 18mm 18mm;

        @top-left { content: ''; }
        @top-center { content: ''; }
        @top-right { content: ''; }
        @bottom-left {
          content: 'Generated with Sheetline AI';
          font-family: 'Inter', 'Noto Sans Sinhala', system-ui, sans-serif;
          font-size: 8.5pt;
          color: #6b7280;
          padding-top: 3mm;
        }
        @bottom-center { content: ''; }
        @bottom-right {
          content: counter(page) ' / ' counter(pages);
          font-family: 'Inter', 'Noto Sans Sinhala', system-ui, sans-serif;
          font-size: 8.5pt;
          font-variant-numeric: tabular-nums;
          color: #6b7280;
          padding-top: 3mm;
        }
      }

      * {
        box-sizing: border-box;
      }

      html,
      body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #111827;
        font-family: 'Inter', 'Noto Sans Sinhala', system-ui, -apple-system, sans-serif;
        font-size: 10.5pt;
        line-height: 1.62;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .doc-header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12pt;
        padding-bottom: 9pt;
        margin-bottom: 14pt;
        border-bottom: 1.2pt solid #111827;
      }

      .doc-brand {
        font-size: 13pt;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: #09090b;
      }

      .doc-meta {
        font-size: 9pt;
        font-weight: 500;
        color: #4b5563;
      }

      .doc-body {
        max-width: 100%;
      }

      .ai-heading-wrap {
        margin-top: 12pt;
        margin-bottom: 5pt;
        break-after: avoid;
        page-break-after: avoid;
      }

      .ai-heading-wrap:first-child {
        margin-top: 0;
      }

      .ai-q-divider {
        margin-top: 16pt;
        padding-top: 12pt;
        border-top: 0.75pt solid #d1d5db;
      }

      .ai-h1,
      .ai-h2,
      .ai-h3 {
        margin: 0;
        font-weight: 600;
        color: #09090b;
        line-height: 1.35;
      }

      .ai-h1 { font-size: 12.5pt; }
      .ai-h2 { font-size: 11.5pt; }
      .ai-h3 { font-size: 10.8pt; }

      .ai-q-badge {
        display: inline-block;
        padding: 1.5pt 6pt;
        border: 0.75pt solid #d1d5db;
        border-radius: 3pt;
        background: #f9fafb;
        font-size: 9.8pt;
        font-weight: 600;
        color: #09090b;
      }

      .ai-p {
        margin: 5pt 0;
        color: #1f2937;
      }

      .ai-list {
        margin: 5pt 0 8pt 0;
        padding-left: 16pt;
        color: #1f2937;
      }

      .ai-list > li {
        margin-bottom: 4.5pt;
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .ai-sublist {
        margin: 3pt 0 0 0;
        padding-left: 14pt;
        list-style-type: circle;
      }

      .ai-sublist > li {
        margin-bottom: 3pt;
      }

      .ai-hr {
        border: none;
        border-top: 0.75pt solid #d1d5db;
        margin: 12pt 0;
      }

      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 9.5pt;
        background: #f3f4f6;
        padding: 0.5pt 3pt;
        border-radius: 2pt;
      }

      /* Math typography */
      .m-inline {
        font-family: 'Cambria Math', 'Times New Roman', Georgia, serif;
        font-size: 10.8pt;
        line-height: 1.5;
        color: #09090b;
        padding: 0 0.5pt;
      }

      .m-display {
        margin: 8pt 0;
        padding: 7pt 10pt;
        text-align: center;
        background: #f9fafb;
        border: 0.6pt solid #e5e7eb;
        border-radius: 4pt;
        font-family: 'Cambria Math', 'Times New Roman', Georgia, serif;
        font-size: 11.5pt;
        line-height: 1.5;
        color: #09090b;
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .m-var { font-style: italic; padding-right: 0.04em; }
      .m-roman { font-family: 'Inter', 'Noto Sans Sinhala', sans-serif; font-style: normal; font-size: 0.94em; }
      .m-sym { font-style: normal; }
      .m-op { margin: 0 0.22em; font-style: normal; }
      .m-op-tight { font-style: normal; }
      .m-delim { font-style: normal; }
      .m-sp-thin { display: inline-block; width: 0.14em; }
      .m-sp-med { display: inline-block; width: 0.36em; }
      .m-sp-quad { display: inline-block; width: 0.95em; }
      .m-bold { font-weight: 700; }

      .m-frac {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        vertical-align: middle;
        line-height: 1.05;
        margin: 0 0.16em;
        font-size: 0.88em;
      }
      .m-frac-sm { font-size: 0.8em; }
      .m-num {
        display: block;
        width: 100%;
        border-bottom: 0.75pt solid #111827;
        padding: 0 0.22em 0.1em 0.22em;
        text-align: center;
        white-space: nowrap;
      }
      .m-den {
        display: block;
        width: 100%;
        padding: 0.1em 0.22em 0 0.22em;
        text-align: center;
        white-space: nowrap;
      }

      .m-sqrt {
        display: inline-flex;
        align-items: stretch;
        vertical-align: middle;
        margin: 0 0.06em;
      }
      .m-sqrt-idx {
        font-size: 0.65em;
        line-height: 1;
        margin-right: -0.14em;
        padding-top: 0.1em;
      }
      .m-rad {
        display: inline-flex;
        align-items: center;
        padding-right: 0.04em;
        font-size: 1.05em;
        line-height: 1;
      }
      .m-rad-body {
        border-top: 0.75pt solid #111827;
        padding: 0.08em 0.14em 0 0.14em;
        line-height: 1.15;
      }

      .m-script {
        display: inline-flex;
        align-items: baseline;
      }
      .m-sup {
        font-size: 0.72em;
        line-height: 1;
        margin-left: 0.03em;
        position: relative;
        top: -0.4em;
      }
      .m-sub {
        font-size: 0.72em;
        line-height: 1;
        margin-left: 0.03em;
        position: relative;
        bottom: -0.2em;
      }
      .m-subsup {
        display: inline-flex;
        flex-direction: column;
        font-size: 0.7em;
        line-height: 1.02;
        margin-left: 0.04em;
        vertical-align: middle;
      }

      .m-bar {
        border-top: 0.75pt solid #111827;
        padding-top: 0.04em;
      }
      .m-accent {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        line-height: 1;
        vertical-align: baseline;
      }
      .m-acc-mark {
        font-size: 0.65em;
        line-height: 0.55;
      }

      .doc-footer {
        margin-top: 18pt;
        padding-top: 8pt;
        border-top: 0.6pt solid #e5e7eb;
        text-align: center;
        font-size: 8.5pt;
        color: #6b7280;
      }
    </style>
  </head>
  <body>
    <header class="doc-header">
      <div class="doc-brand">Sheetline AI &mdash; ${safeTitle}</div>
      <div class="doc-meta">${dateLabel}</div>
    </header>
    <main class="doc-body">
      ${bodyHtml}
    </main>
    <footer class="doc-footer">Generated with Sheetline AI</footer>
  </body>
</html>`;
}

/**
 * Opens a hidden iframe containing a clean white A4 portrait document with
 * rendered Markdown, math formulas, and Sinhala font support, then triggers
 * the browser print/save-as-PDF dialog without affecting the main sheet.
 */
export function exportAIOutputToPdf(
  title: string,
  markdown: string,
  exportDocumentTitle?: string
): void {
  if (!markdown.trim()) return;

  const previousTopTitle = document.title;
  const restoreTopTitle = () => {
    if (exportDocumentTitle && document.title === exportDocumentTitle) {
      document.title = previousTopTitle;
    }
  };

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const cleanup = () => {
    restoreTopTitle();
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }

    const triggerPrint = () => {
      if (exportDocumentTitle) {
        document.title = exportDocumentTitle;
      }
      try {
        win.focus();
        win.print();
      } finally {
        win.addEventListener('afterprint', cleanup, { once: true });
        window.setTimeout(cleanup, 60000);
      }
    };

    const docFonts = (win.document as Document & { fonts?: FontFaceSet }).fonts;
    if (docFonts?.ready) {
      let printed = false;
      const runOnce = () => {
        if (printed) return;
        printed = true;
        triggerPrint();
      };
      // Wait briefly for Sinhala/Inter fonts, with a short timeout so offline never hangs.
      docFonts.ready.then(runOnce).catch(runOnce);
      window.setTimeout(runOnce, 600);
    } else {
      window.setTimeout(triggerPrint, 120);
    }
  };

  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    cleanup();
    return;
  }

  doc.open();
  doc.write(buildPrintableDocumentHtml(title, markdown, exportDocumentTitle));
  doc.close();
}
