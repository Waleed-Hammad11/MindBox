import { buildHighlightScript } from './highlight-script';

export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/<\//g, '<\\/')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildPostToAppScript(renderId?: string): string {
  const renderIdExpr =
    renderId !== undefined ? safeJsonForScript(renderId) : 'undefined';

  return `  var RENDER_ID = ${renderIdExpr};
  function postToApp(msg) {
    if (RENDER_ID !== undefined && msg && typeof msg === 'object' && msg.renderId === undefined) {
      msg.renderId = RENDER_ID;
    }
    var payload = JSON.stringify(msg);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(payload);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  }`;
}

export function buildCollectHeadingsScript(selector: string): string {
  return `  function collectHeadings(outEntries) {
    var usedIds = new Set();
    var allWithId = document.querySelectorAll('[id]');
    for (var j = 0; j < allWithId.length; j++) {
      if (allWithId[j].id) usedIds.add(allWithId[j].id);
    }
    var nodes = document.querySelectorAll(${safeJsonForScript(selector)});
    var list = [];
    var nextFallback = 0;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.closest && el.closest('svg, style, template, noscript')) continue;
      var text = (el.textContent || '').trim();
      if (!text) continue;
      if (!el.id) {
        while (usedIds.has('h-' + nextFallback)) {
          nextFallback++;
        }
        el.id = 'h-' + nextFallback;
        usedIds.add(el.id);
        nextFallback++;
      }
      var level = parseInt(el.tagName.substring(1), 10);
      list.push({ id: el.id, level: level, text: text });
      if (outEntries) {
        outEntries.push({ id: el.id, el: el, top: 0 });
      }
    }
    return list;
  }`;
}

/**
 * Generates the app-owned JavaScript executed inside the Reader WebView.
 * Note: User HTML is sanitized before injection; this is the only script allowed.
 */
export function buildReaderScript(
  initialScrollRatio = 0,
  initialHighlightsJson = '[]',
  renderId?: string,
): string {
  const safeRatio = Number.isFinite(initialScrollRatio)
    ? Math.max(0, Math.min(1, initialScrollRatio))
    : 0;

  return `(function () {
${buildPostToAppScript(renderId)}

${buildCollectHeadingsScript('main h1:not(.note-title), main h2, main h3')}

  var cachedHeadings = [];

  function measureCachedHeadings() {
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    for (var i = 0; i < cachedHeadings.length; i++) {
      cachedHeadings[i].top = cachedHeadings[i].el.getBoundingClientRect().top + scrollTop;
    }
  }

  function refreshHeadingCache() {
    var entries = [];
    var list = collectHeadings(entries);
    cachedHeadings = entries;
    measureCachedHeadings();
    return list;
  }

  var geometryRaf = 0;
  function scheduleGeometryRefresh() {
    if (geometryRaf) return;
    geometryRaf = window.requestAnimationFrame(function () {
      geometryRaf = 0;
      measureCachedHeadings();
    });
  }

  function restoreScroll(ratio) {
    if (!(ratio > 0)) return;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll > 0) {
      window.scrollTo(0, Math.round(maxScroll * ratio));
    }
  }

  var lastSentProgress = -1;
  var lastSentScrollY = -100;
  var lastProgressTime = 0;
  var lastSentHeadingId = '__init__';
  var lastHeadingTime = 0;
  var trailingScrollTimer = null;

  function computeActiveHeadingId(scrollTop) {
    var activeId = null;
    for (var i = 0; i < cachedHeadings.length; i++) {
      if (cachedHeadings[i].top - scrollTop <= 120) {
        activeId = cachedHeadings[i].id;
      } else {
        break;
      }
    }
    if (!activeId && cachedHeadings.length > 0) {
      activeId = cachedHeadings[0].id;
    }
    return activeId;
  }

  function updateScrollState(force) {
    var now = Date.now();
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    var progress = maxScroll > 0 ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;

    if (
      force ||
      ((now - lastProgressTime >= 80 ||
        Math.abs(progress - lastSentProgress) >= 0.02 ||
        Math.abs(scrollTop - lastSentScrollY) >= 12 ||
        progress === 0 ||
        progress === 1) &&
        (Math.abs(progress - lastSentProgress) >= 0.005 ||
          Math.abs(scrollTop - lastSentScrollY) >= 8))
    ) {
      lastSentProgress = progress;
      lastSentScrollY = scrollTop;
      lastProgressTime = now;
      postToApp({ type: 'SCROLL_PROGRESS', progress: progress, scrollY: scrollTop });
    }

    var activeId = computeActiveHeadingId(scrollTop);
    if (activeId !== lastSentHeadingId && (force || now - lastHeadingTime >= 120)) {
      lastSentHeadingId = activeId;
      lastHeadingTime = now;
      postToApp({ type: 'ACTIVE_HEADING', headingId: activeId });
    }

    if (!force) {
      if (trailingScrollTimer) clearTimeout(trailingScrollTimer);
      trailingScrollTimer = setTimeout(function () {
        trailingScrollTimer = null;
        var st = window.scrollY || document.documentElement.scrollTop || 0;
        var mx = document.documentElement.scrollHeight - window.innerHeight;
        var p = mx > 0 ? Math.max(0, Math.min(1, st / mx)) : 0;
        if (
          Math.abs(p - lastSentProgress) >= 0.002 ||
          Math.abs(st - lastSentScrollY) >= 4
        ) {
          lastSentProgress = p;
          lastSentScrollY = st;
          lastProgressTime = Date.now();
          postToApp({ type: 'SCROLL_PROGRESS', progress: p, scrollY: st });
        }
        var trailingId = computeActiveHeadingId(st);
        if (trailingId !== lastSentHeadingId) {
          lastSentHeadingId = trailingId;
          lastHeadingTime = Date.now();
          postToApp({ type: 'ACTIVE_HEADING', headingId: trailingId });
        }
      }, 140);
    }
  }

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        updateScrollState(false);
      });
    }
  }, { passive: true });

  window.addEventListener('load', scheduleGeometryRefresh);
  window.addEventListener('resize', scheduleGeometryRefresh);

  document.addEventListener('click', function (e) {
    var copyBtn = e.target && e.target.closest ? e.target.closest('[data-copy-code]') : null;
    if (copyBtn) {
      var block = copyBtn.closest('.code-block');
      var codeEl = block ? block.querySelector('pre code') : null;
      if (codeEl) {
        e.preventDefault();
        var codeText = codeEl.textContent || '';
        postToApp({ type: 'COPY_CODE', code: codeText });
        var origLabel = copyBtn.getAttribute('data-copy-label') || copyBtn.textContent || 'Copy';
        if (!copyBtn.getAttribute('data-copy-label')) {
          copyBtn.setAttribute('data-copy-label', origLabel);
        }
        if (copyBtn._copyTimer) clearTimeout(copyBtn._copyTimer);
        copyBtn.textContent = 'Copying…';
        copyBtn.classList.add('is-copying');
        copyBtn._copyTimer = setTimeout(function () {
          copyBtn.textContent = origLabel;
          copyBtn.classList.remove('is-copying');
          copyBtn._copyTimer = null;
        }, 900);
      }
      return;
    }

    var chip = e.target && e.target.closest ? e.target.closest('[data-jump-id]') : null;
    if (chip) {
      var targetEl = document.getElementById(chip.getAttribute('data-jump-id'));
      if (targetEl) {
        e.preventDefault();
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    var target = e.target;
    while (target && target.tagName !== 'A') {
      target = target.parentElement;
    }
    if (!target) return;
    var href = target.getAttribute('href');
    if (!href) return;
    if (href.charAt(0) === '#') {
      var el = document.getElementById(href.slice(1));
      if (el) {
        e.preventDefault();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    e.preventDefault();
    postToApp({ type: 'LINK_TAPPED', url: href });
  });

  document.addEventListener('change', function (e) {
    var cb = e.target;
    if (!cb || cb.tagName !== 'INPUT' || cb.type !== 'checkbox') return;
    var li = cb.closest ? cb.closest('li.task[data-task-index]') : null;
    if (!li) return;
    var taskIndex = parseInt(li.getAttribute('data-task-index'), 10);
    if (isNaN(taskIndex)) return;
    li.classList.toggle('task-done', !!cb.checked);
    postToApp({ type: 'TOGGLE_CHECKBOX', taskIndex: taskIndex, checked: !!cb.checked });
  });

  function applyDirection(dir) {
    var root = document.documentElement;
    root.setAttribute('dir', dir);
    var blocks = document.querySelectorAll('main p, main li, main blockquote, main h1, main h2, main h3, main h4, main h5, main h6, main th, main td, main table');
    for (var i = 0; i < blocks.length; i++) {
      if (dir === 'auto') {
        blocks[i].setAttribute('dir', 'auto');
      } else {
        blocks[i].setAttribute('dir', dir);
      }
    }
    scheduleGeometryRefresh();
  }

  ${buildHighlightScript(initialHighlightsJson)}

  window.__mindboxReceiveMessage = function (msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'SET_THEME':
        if (msg.mode) {
          document.documentElement.style.colorScheme = (msg.mode === 'light' || msg.mode === 'sepia') ? 'light' : 'dark';
        }
        if (msg.cssVars) {
          var keys = Object.keys(msg.cssVars);
          for (var i = 0; i < keys.length; i++) {
            document.documentElement.style.setProperty(keys[i], msg.cssVars[keys[i]]);
          }
        }
        break;
      case 'SET_FONT_SIZE':
        document.documentElement.style.setProperty('--font-scale', String((msg.percent || 100) / 100));
        scheduleGeometryRefresh();
        break;
      case 'SET_DIRECTION':
        applyDirection(msg.direction || 'auto');
        break;
      case 'SET_HIGHLIGHTS':
        applyHighlights(msg.highlights || []);
        scheduleGeometryRefresh();
        break;
      case 'SCROLL_TO_HEADING':
        var heading = document.getElementById(msg.headingId);
        if (heading) {
          heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      case 'SCROLL_TO_HIGHLIGHT':
        scrollToAndFlashHighlight(msg.highlightId);
        break;
      case 'CLEAR_SELECTION':
        var sel = window.getSelection();
        if (sel) sel.removeAllRanges();
        break;
      case 'RESTORE_SCROLL':
        restoreScroll(msg.ratio || 0);
        break;
    }
  };

  window.addEventListener('message', function (event) {
    try {
      var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      window.__mindboxReceiveMessage(data);
    } catch (_) {}
  });

  function enableInteractiveTasks() {
    var inputs = document.querySelectorAll('#note-body li.task[data-task-index] input[type="checkbox"]');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].disabled = false;
      inputs[i].removeAttribute('disabled');
    }
  }

  var initialized = false;
  function onInit() {
    if (initialized) return;
    initialized = true;
    enableInteractiveTasks();
    applyHighlights(currentHighlights);
    var tocHeadings = refreshHeadingCache();
    postToApp({ type: 'TOC', headings: tocHeadings });
    restoreScroll(${safeRatio});
    updateScrollState(true);
    if (typeof ResizeObserver === 'function') {
      var target = document.getElementById('note-body') || document.querySelector('main') || document.body;
      if (target) {
        var ro = new ResizeObserver(function () {
          scheduleGeometryRefresh();
        });
        ro.observe(target);
      }
    }
    postToApp({ type: 'READY' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onInit);
  } else {
    onInit();
  }
})();`;
}
