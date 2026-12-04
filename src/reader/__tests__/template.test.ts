import {
  prepareRenderedNoteHtml,
  renderInteractiveHtmlDocument,
  renderNoteToHTML,
  scanHtmlTopLevel,
  stripExternalNetworkLoaders,
  themeToCssVars,
} from '../template';
import { buildReaderScript } from '../reader-script';
import { darkTheme, lightTheme, sepiaTheme } from '../../theme';
import type { Highlight } from '../../data/types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { JSDOM } = require('jsdom') as {
  JSDOM: new (
    html: string,
    options?: { runScripts?: 'dangerously'; beforeParse?: (window: Window) => void },
  ) => { window: Window & typeof globalThis };
};

const openWindows: (Window & typeof globalThis)[] = [];

afterEach(() => {
  while (openWindows.length > 0) {
    const w = openWindows.pop();
    try {
      w?.close();
    } catch {
      // Ignore already closed JSDOM window
    }
  }
});

async function runDocumentInJsdom(
  html: string,
  onBeforeParse?: (win: Window & typeof globalThis) => void,
) {
  const messages: Record<string, unknown>[] = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(win) {
      openWindows.push(win as Window & typeof globalThis);
      const w = win as unknown as {
        ReactNativeWebView?: { postMessage: (data: string) => void };
        requestAnimationFrame?: (cb: () => void) => number;
        cancelAnimationFrame?: (id: number) => void;
        URL: { createObjectURL?: (obj: unknown) => string };
      };
      w.ReactNativeWebView = {
        postMessage: (data: string) => {
          messages.push(JSON.parse(data) as Record<string, unknown>);
        },
      };
      if (!w.URL.createObjectURL) {
        w.URL.createObjectURL = () => 'blob:mock-offline-url';
      }
      if (!w.requestAnimationFrame) {
        w.requestAnimationFrame = (cb: () => void) =>
          win.setTimeout(cb, 0) as unknown as number;
        w.cancelAnimationFrame = (id: number) => win.clearTimeout(id);
      }
      onBeforeParse?.(win as Window & typeof globalThis);
    },
  });

  if (dom.window.document.readyState === 'loading') {
    await new Promise<void>((resolve) => {
      dom.window.document.addEventListener('DOMContentLoaded', () => resolve(), {
        once: true,
      });
    });
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 10));

  return { win: dom.window, messages };
}

describe('HTML top-level scanner, interactive viewer & bridge isolation', () => {
  it('does not match </body> or <script> inside inline JS strings/comments (no script leak)', async () => {
    const htmlWithExportCode = `<!DOCTYPE html>
<html>
<head><title>Canvas Exporter</title></head>
<body>
  <div id="app">Interactive Tool</div>
  <script>
    // </body></html> in comment
    var tpl = '<!DOCTYPE html><html><head></head><body><p>Exported</p><script src="https://evil.com/ignored.js"><\\/script></body></html>';
    var url = URL.createObjectURL(new Blob([tpl], { type: 'text/html' }));
    window.__tplOk = tpl.indexOf('</body>') !== -1 && typeof url === 'string';
  </script>
</body>
</html>`;

    const rendered = renderInteractiveHtmlDocument(
      { title: 'Canvas Exporter', content: htmlWithExportCode },
      { renderId: 'render-1' },
    );

    expect(rendered).toContain("var tpl = '<!DOCTYPE html><html><head></head><body>");
    // Ensure the actual JS line stayed intact inside the single inline <script>
    expect(rendered).toContain(
      "var url = URL.createObjectURL(new Blob([tpl], { type: 'text/html' }));",
    );
    const bodyTextOnly = rendered.replace(/<script\b[\s\S]*?<\/script>/gi, '');
    expect(bodyTextOnly).not.toContain('URL.createObjectURL');
    expect(bodyTextOnly).toContain('Interactive Tool');
    expect(rendered).toContain("img-src data: blob:");
    expect(rendered).toContain("connect-src 'none'");

    const { win, messages } = await runDocumentInJsdom(rendered);
    expect((win as unknown as { __tplOk?: boolean }).__tplOk).toBe(true);
    expect(messages.filter((m) => m.type === 'READY')).toHaveLength(1);
    expect(messages.filter((m) => m.type === 'TOC')).toHaveLength(1);
    expect(messages.every((m) => m.renderId === 'render-1')).toBe(true);
  });

  it('strips only top-level external loaders without swallowing subsequent inline scripts', () => {
    const dirty = `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src *">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="https://cdn.example.com/app.css">
  <link rel="icon" href="data:image/png;base64,AAAA">
  <script src="https://cdn.example.com/self-closing.js" />
  <script src="https://cdn.example.com/lib.js">/* fallback */</script>
  <script>window.__inlineSurvived = '<img src="https://stay-in-js.example/a.png">';</script>
  <style>/* <link rel="stylesheet" href="https://stay-in-style.example/a.css"> */</style>
</head>
<body>
  <!-- <img src="https://stay-in-comment.example/a.png"> -->
  <img alt="a > b" src="https://tracker.example/pixel.png">
  <img src="data:image/png;base64,BBBB" alt="local">
  <img src="blob:null/123" alt="canvas">
  <iframe src="https://ads.example/frame"><p>Fallback</p></iframe>
  <p>Visible $$ and $' content</p>
</body>
</html>`;

    const stripped = stripExternalNetworkLoaders(dirty);
    expect(stripped).not.toContain('https://cdn.example.com/app.css');
    expect(stripped).not.toContain('https://cdn.example.com/self-closing.js');
    expect(stripped).not.toContain('https://cdn.example.com/lib.js');
    expect(stripped).not.toContain('https://tracker.example/pixel.png');
    expect(stripped).not.toContain('https://ads.example/frame');
    expect(stripped).not.toContain('Content-Security-Policy');
    expect(stripped).toContain('window.__inlineSurvived');
    expect(stripped).toContain('stay-in-js.example');
    expect(stripped).toContain('stay-in-style.example');
    expect(stripped).toContain('stay-in-comment.example');
    expect(stripped).toContain('data:image/png;base64,AAAA');
    expect(stripped).toContain('data:image/png;base64,BBBB');
    expect(stripped).toContain('blob:null/123');

    const rendered = renderInteractiveHtmlDocument(
      { title: 'Dollars', content: dirty },
      { renderId: 'r-2' },
    );
    expect(rendered).toContain("Visible $$ and $' content");
    // Does not duplicate existing viewport meta
    expect(rendered.match(/<meta\b[^>]*name=["']viewport["']/gi)).toHaveLength(1);
  });

  it('prevents duplicate MindBox bridge init when re-importing exported HTML', async () => {
    const firstExport = renderNoteToHTML(
      { title: 'Exported Note', format: 'markdown', content: '# Section One\n\nBody text' },
      darkTheme,
      { includeScript: true, renderId: 'old-export' },
    );

    const reimported = renderInteractiveHtmlDocument(
      { title: 'Reimported', content: firstExport },
      { renderId: 'fresh-render', initialScrollRatio: 0.25 },
    );

    const scriptTags = reimported.match(/id="mindbox-reader-script"/g) ?? [];
    expect(scriptTags).toHaveLength(1);
    expect(reimported).not.toContain('"old-export"');
    expect(reimported).toContain('"fresh-render"');

    const { messages } = await runDocumentInJsdom(reimported);
    expect(messages.filter((m) => m.type === 'READY')).toHaveLength(1);
    expect(messages.filter((m) => m.type === 'TOC')).toHaveLength(1);
    expect(messages.every((m) => m.renderId === 'fresh-render')).toBe(true);
  });

  it('masks script/style/svg/template/comments for interactive TOC and avoids h-0 collisions', async () => {
    const rawHtml = `<!DOCTYPE html><html><body>
      <!-- <h1>Commented</h1> -->
      <script>var h = '<h1>Inside Script</h1>';</script>
      <style>/* <h2>Inside Style</h2> */</style>
      <template><h2>Inside Template</h2></template>
      <svg><foreignObject><h1>Inside SVG</h1></foreignObject></svg>
      <h1>First Unidentified</h1>
      <h2 id="h-0">Preexisting h-0</h2>
      <h3>Third Heading</h3>
    </body></html>`;

    const prepared = prepareRenderedNoteHtml(
      { title: 'HTML', format: 'html', content: rawHtml },
      darkTheme,
      { htmlMode: 'interactive', renderId: 'toc-r1' },
    );

    expect(prepared.plainText).toBe('');
    expect(prepared.headings).toEqual([
      { id: 'h-1', level: 1, text: 'First Unidentified' },
      { id: 'h-0', level: 2, text: 'Preexisting h-0' },
      { id: 'h-2', level: 3, text: 'Third Heading' },
    ]);

    const { messages } = await runDocumentInJsdom(prepared.html);
    const tocMsg = messages.find((m) => m.type === 'TOC') as
      | { headings: { id: string; level: number; text: string }[] }
      | undefined;
    expect(tocMsg?.headings).toEqual(prepared.headings);
  });

  it('scanHtmlTopLevel handles unclosed tags and bare < characters gracefully', () => {
    const segments = scanHtmlTopLevel('<p>2 < 5 and x > 1</p><script>if (a < b) {}</script>');
    expect(segments.some((s) => s.kind === 'script')).toBe(true);
    expect(segments.some((s) => s.kind === 'text' && s.raw.includes('2 < 5'))).toBe(true);
  });
});

describe('Theme CSS vars, Safe Reader typography & explicit direction', () => {
  it('includes semantic accent and table vars in themeToCssVars', () => {
    const vars = themeToCssVars(lightTheme);
    expect(vars['--accent']).toBe(lightTheme.accent);
    expect(vars['--on-accent']).toBe(lightTheme.onAccent);
    expect(vars['--accent-soft']).toBe(lightTheme.accentSoft);
    expect(vars['--alt-row']).toBe(lightTheme.alternateRow);
    expect(vars['--border-strong']).toBe(lightTheme.borderStrong);
  });

  it('honors explicit rtl/ltr direction on body blocks while keeping Quiet Study CSS', () => {
    const prepared = prepareRenderedNoteHtml(
      {
        title: 'Study Note',
        format: 'markdown',
        content: '# Heading\n\nParagraph text\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n$$x^2$$',
      },
      sepiaTheme,
      {
        direction: 'rtl',
        suppressDuplicateTitle: true,
        renderId: 'reader-99',
      },
    );

    expect(prepared.html).toContain('<html dir="rtl">');
    expect(prepared.bodyHtml).toContain('<p dir="rtl">Paragraph text</p>');
    expect(prepared.html).not.toContain('class="note-title"');
    expect(prepared.html).not.toContain('class="quick-chips"');
    expect(prepared.html).toContain('color-scheme: light;');
    expect(prepared.html).toContain('max-width: 72ch;');
    expect(prepared.html).toContain('line-height: 1.68;');
    expect(prepared.html).toContain('line-height: 1.82;');
    expect(prepared.html).toContain('padding: 16px 18px 92px;');
    expect(prepared.html).toContain('env(safe-area-inset-left)');
    expect(prepared.html).toContain('env(safe-area-inset-right)');
    expect(prepared.html).toContain('overflow-wrap: normal;');
    expect(prepared.html).toContain('background: var(--alt-row);');
    expect(prepared.html).toContain('border: 1px solid var(--border);');
  });
});

describe('Reader & highlight runtime DOM behavior', () => {
  it('wraps multiple highlights in a single TreeWalker pass and handles touch taps cleanly', async () => {
    const highlights: Highlight[] = [
      {
        id: 'hl-1',
        noteId: 'n1',
        color: 'yellow',
        comment: 'First **note**',
        exact: 'Alpha',
        prefix: '',
        suffix: ' Beta',
        createdAt: 1,
      },
      {
        id: 'hl-2',
        noteId: 'n1',
        color: 'blue',
        comment: null,
        exact: 'Gamma',
        prefix: 'Beta ',
        suffix: '',
        createdAt: 2,
      },
      {
        id: 'hl-overlap',
        noteId: 'n1',
        color: 'pink',
        comment: null,
        exact: 'Alpha Beta',
        prefix: '',
        suffix: '',
        createdAt: 3,
      },
    ];

    const html = renderNoteToHTML(
      {
        title: 'Highlights',
        format: 'markdown',
        content: '# Intro\n\nAlpha Beta Gamma\n\n```js\nconst x = 1;\n```',
      },
      darkTheme,
      { highlights, renderId: 'hl-run' },
    );

    let treeWalkerCount = 0;
    const { win, messages } = await runDocumentInJsdom(html, (w) => {
      const origCreateTreeWalker = w.document.createTreeWalker.bind(w.document);
      w.document.createTreeWalker = ((
        ...args: Parameters<Document['createTreeWalker']>
      ) => {
        treeWalkerCount++;
        return origCreateTreeWalker(...args);
      }) as Document['createTreeWalker'];
    });

    // Only ONE TreeWalker traversal across all 3 highlights on init
    expect(treeWalkerCount).toBe(1);

    const marks = win.document.querySelectorAll('mark.hl');
    expect(marks).toHaveLength(2);
    expect(marks[0].getAttribute('data-highlight-id')).toBe('hl-1');
    expect(marks[1].getAttribute('data-highlight-id')).toBe('hl-2');

    // Touch tap on mark with comment shows hover card and emits HIGHLIGHT_TAPPED
    const touchEvt = new win.Event('touchstart', { bubbles: true });
    win.document.dispatchEvent(touchEvt);
    marks[0].dispatchEvent(
      new win.MouseEvent('click', { bubbles: true, cancelable: true }),
    );

    const card = win.document.getElementById('mindbox-hover-card');
    expect(card).not.toBeNull();
    expect(card?.style.display).toBe('block');
    expect(card?.innerHTML).toContain('<strong>note</strong>');

    const tappedMsg = messages.find((m) => m.type === 'HIGHLIGHT_TAPPED');
    expect(tappedMsg).toEqual({
      type: 'HIGHLIGHT_TAPPED',
      highlightId: 'hl-1',
      color: 'yellow',
      renderId: 'hl-run',
    });

    // Tapping outside hides hover card
    win.document.body.dispatchEvent(
      new win.MouseEvent('click', { bubbles: true }),
    );
    expect(card?.style.display).toBe('none');

    // Copy code button emits COPY_CODE cleanly without false "Copied!" label
    const copyBtn = win.document.querySelector(
      '[data-copy-code]',
    ) as HTMLButtonElement | null;
    expect(copyBtn).not.toBeNull();
    copyBtn?.click();
    expect(copyBtn?.textContent).toBe('Copying…');
    expect(messages.find((m) => m.type === 'COPY_CODE')).toEqual({
      type: 'COPY_CODE',
      code: 'const x = 1;',
      renderId: 'hl-run',
    });
  });

  it('builds reader script with renderId attached to postToApp', () => {
    const script = buildReaderScript(0.5, '[]', 'rid-7');
    expect(script).toContain('"rid-7"');
    expect(script).toContain('cachedHeadings');
  });
});

describe('useNoteStore load safety & draft preservation', () => {
  it('sets loadError without wiping note/notFound, drops stale loads, and preserves dirty draft on cleanup failure', async () => {
    let failGet = false;
    let failUpdate = false;
    const slowResolvers: ((n: unknown) => void)[] = [];
    const notes = new Map([
      [
        'n1',
        {
          id: 'n1',
          title: 'Note One',
          content: 'Body 1',
          format: 'markdown',
          folderId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      [
        'n2',
        {
          id: 'n2',
          title: 'Note Two',
          content: 'Body 2',
          format: 'markdown',
          folderId: null,
          createdAt: 2,
          updatedAt: 2,
        },
      ],
    ]);

    let storeModule!: typeof import('../../state/note-store');
    jest.isolateModules(() => {
      jest.doMock('../../state/db-provider', () => ({
        getDB: () => ({
          getNote: (id: string) => {
            if (failGet) return Promise.reject(new Error('DB read failed'));
            if (id === 'slow') {
              return new Promise((res) => {
                slowResolvers.push(res);
              });
            }
            return Promise.resolve(notes.get(id) ?? null);
          },
          updateNote: (
            id: string,
            patch: { title?: string; content?: string },
          ) => {
            if (failUpdate) return Promise.reject(new Error('DB write failed'));
            const prev = notes.get(id);
            if (prev) {
              notes.set(id, { ...prev, ...patch });
            }
            return Promise.resolve();
          },
        }),
      }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      storeModule = require('../../state/note-store');
    });

    const { useNoteStore } = storeModule;
    await useNoteStore.getState().loadNote('n1');
    expect(useNoteStore.getState().note?.id).toBe('n1');

    // Stale load response is ignored when newer loadNote completes first
    const slowPromise = useNoteStore.getState().loadNote('slow');
    await useNoteStore.getState().loadNote('n2');
    expect(useNoteStore.getState().note?.id).toBe('n2');
    slowResolvers.forEach((fn) => fn(notes.get('n1')));
    await slowPromise;
    expect(useNoteStore.getState().note?.id).toBe('n2');

    // Switching to another note clears stale note; loadError does not mark notFound
    failGet = true;
    await useNoteStore.getState().loadNote('n1');
    expect(useNoteStore.getState().loadError).toBe('DB read failed');
    expect(useNoteStore.getState().notFound).toBe(false);
    expect(useNoteStore.getState().note).toBeNull();

    useNoteStore.getState().clearError();
    expect(useNoteStore.getState().loadError).toBeNull();
    failGet = false;

    // Cleanup failure preserves dirty draft & surfaces loadError
    await useNoteStore.getState().loadNote('n2');
    useNoteStore.getState().updateContent('Unsaved critical draft');
    failUpdate = true;
    useNoteStore.getState().cleanup();
    await new Promise((r) => setTimeout(r, 10));
    expect(useNoteStore.getState().isDirty).toBe(true);
    expect(useNoteStore.getState().note?.content).toBe('Unsaved critical draft');
    expect(useNoteStore.getState().loadError).toBe('DB write failed');
  });
});
