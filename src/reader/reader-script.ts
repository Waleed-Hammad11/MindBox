import { buildHighlightScript } from './highlight-script';

/**
 * Generates the app-owned JavaScript executed inside the Reader WebView.
 * Note: User HTML is sanitized before injection; this is the only script allowed.
 */
export function buildReaderScript(
  initialScrollRatio = 0,
  initialHighlightsJson = '[]',
): string {
  const safeRatio = Number.isFinite(initialScrollRatio)
    ? Math.max(0, Math.min(1, initialScrollRatio))
    : 0;

  return `(function () {
  function postToApp(msg) {
    var payload = JSON.stringify(msg);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(payload);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  }

  function collectHeadings() {
    var nodes = document.querySelectorAll('main h1:not(.note-title), main h2, main h3');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el.id) el.id = 'h-' + i;
      var level = parseInt(el.tagName.substring(1), 10);
      var text = (el.textContent || '').trim();
      if (text) {
        list.push({ id: el.id, level: level, text: text });
      }
    }
    return list;
  }

  function restoreScroll(ratio) {
    if (!(ratio > 0)) return;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll > 0) {
      window.scrollTo(0, Math.round(maxScroll * ratio));
    }
  }

  var lastSentProgress = -1;
  var lastProgressTime = 0;
  var lastSentHeadingId = '__init__';

  function updateScrollState(force) {
    var now = Date.now();
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    var progress = maxScroll > 0 ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;
    if (
      force ||
      now - lastProgressTime >= 120 ||
      Math.abs(progress - lastSentProgress) >= 0.02 ||
      progress === 0 ||
      progress === 1
    ) {
      if (force || Math.abs(progress - lastSentProgress) >= 0.005) {
        lastSentProgress = progress;
        lastProgressTime = now;
        postToApp({ type: 'SCROLL_PROGRESS', progress: progress });
      }
    }

    var headings = document.querySelectorAll('main h1:not(.note-title), main h2, main h3');
    var activeId = null;
    for (var i = 0; i < headings.length; i++) {
      var rect = headings[i].getBoundingClientRect();
      if (rect.top <= 120) {
        activeId = headings[i].id;
      } else {
        break;
      }
    }
    if (!activeId && headings.length > 0) {
      activeId = headings[0].id;
    }
    if (force || activeId !== lastSentHeadingId) {
      lastSentHeadingId = activeId;
      postToApp({ type: 'ACTIVE_HEADING', headingId: activeId });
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

  document.addEventListener('click', function (e) {
    var copyBtn = e.target && e.target.closest ? e.target.closest('[data-copy-code]') : null;
    if (copyBtn) {
      var block = copyBtn.closest('.code-block');
      var codeEl = block ? block.querySelector('pre code') : null;
      if (codeEl) {
        e.preventDefault();
        var codeText = codeEl.textContent || '';
        postToApp({ type: 'COPY_CODE', code: codeText });
        var oldLabel = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(function () { copyBtn.textContent = oldLabel; }, 1400);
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
  }

  ${buildHighlightScript(initialHighlightsJson)}

  window.__mindboxReceiveMessage = function (msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'SET_THEME':
        if (msg.cssVars) {
          var keys = Object.keys(msg.cssVars);
          for (var i = 0; i < keys.length; i++) {
            document.documentElement.style.setProperty(keys[i], msg.cssVars[keys[i]]);
          }
        }
        break;
      case 'SET_FONT_SIZE':
        document.documentElement.style.setProperty('--font-scale', String((msg.percent || 100) / 100));
        break;
      case 'SET_DIRECTION':
        applyDirection(msg.direction || 'auto');
        break;
      case 'SET_HIGHLIGHTS':
        applyHighlights(msg.highlights || []);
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

  function onInit() {
    enableInteractiveTasks();
    applyHighlights(currentHighlights);
    postToApp({ type: 'TOC', headings: collectHeadings() });
    restoreScroll(${safeRatio});
    updateScrollState(true);
    postToApp({ type: 'READY' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onInit);
  } else {
    onInit();
  }
})();`;
}
