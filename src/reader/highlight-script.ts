/**
 * Generates the WebView DOM highlight & text-selection script.
 * Works uniformly on both Markdown-rendered HTML and sanitized HTML notes.
 */
export function buildHighlightScript(initialHighlightsJson = '[]'): string {
  return `
  var currentHighlights = ${initialHighlightsJson};
  var hoverCard = null;
  var activeHoverHighlightId = null;
  var lastTouchTime = 0;

  function ensureHoverCard() {
    if (!hoverCard) {
      hoverCard = document.createElement('div');
      hoverCard.id = 'mindbox-hover-card';
      hoverCard.style.display = 'none';
      document.body.appendChild(hoverCard);
    }
    return hoverCard;
  }

  function hideHoverCard() {
    activeHoverHighlightId = null;
    if (hoverCard) hoverCard.style.display = 'none';
  }

  function showHoverCard(mark) {
    var html = mark.getAttribute('data-comment-html');
    if (!html) return;
    var card = ensureHoverCard();
    card.innerHTML = html;
    card.style.display = 'block';
    var rect = mark.getBoundingClientRect();
    var cardHeight = card.offsetHeight || 120;
    var top = rect.bottom + 8;
    if (top + cardHeight > window.innerHeight - 12 && rect.top - cardHeight - 8 >= 12) {
      top = rect.top - cardHeight - 8;
    } else {
      top = Math.min(window.innerHeight - 140, Math.max(12, top));
    }
    var left = Math.max(8, Math.min(window.innerWidth - Math.min(280, window.innerWidth - 16) - 8, rect.left));
    card.style.top = top + 'px';
    card.style.left = left + 'px';
    activeHoverHighlightId = mark.getAttribute('data-highlight-id');
  }

  function unwrapHighlights() {
    var marks = document.querySelectorAll('mark.hl[data-highlight-id]');
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (!parent) continue;
      while (mark.firstChild) {
        parent.insertBefore(mark.firstChild, mark);
      }
      parent.removeChild(mark);
      parent.normalize();
    }
  }

  function getContentRoot() {
    return document.getElementById('note-body') || document.querySelector('main');
  }

  function collectTextNodes(root) {
    var nodes = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
        var p = node.parentElement;
        if (p && (p.tagName === 'SCRIPT' || p.tagName === 'STYLE' || p.classList.contains('note-title'))) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = walker.nextNode())) {
      nodes.push(n);
    }
    return nodes;
  }

  function buildFullTextIndex(nodes) {
    var full = '';
    var map = [];
    for (var i = 0; i < nodes.length; i++) {
      var val = nodes[i].nodeValue || '';
      map.push({ node: nodes[i], start: full.length, end: full.length + val.length });
      full += val;
    }
    return { full: full, map: map };
  }

  function findBestMatch(fullText, exact, prefix, suffix) {
    if (!exact) return -1;
    var candidates = [];
    var pos = 0;
    while (pos <= fullText.length - exact.length) {
      var idx = fullText.indexOf(exact, pos);
      if (idx === -1) break;
      candidates.push(idx);
      pos = idx + 1;
    }
    if (candidates.length === 0) return -1;
    if (candidates.length === 1) return candidates[0];

    var bestIdx = candidates[0];
    var bestScore = -1;
    for (var c = 0; c < candidates.length; c++) {
      var idx = candidates[c];
      var score = 0;
      if (prefix) {
        var before = fullText.slice(Math.max(0, idx - prefix.length), idx);
        var k = 0;
        while (k < before.length && k < prefix.length && before[before.length - 1 - k] === prefix[prefix.length - 1 - k]) {
          score++;
          k++;
        }
      }
      if (suffix) {
        var after = fullText.slice(idx + exact.length, idx + exact.length + suffix.length);
        var m = 0;
        while (m < after.length && m < suffix.length && after[m] === suffix[m]) {
          score++;
          m++;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }

  function findFirstEntryIndex(map, startIdx) {
    var lo = 0;
    var hi = map.length - 1;
    var ans = map.length;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (map[mid].end > startIdx) {
        ans = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    return ans;
  }

  function wrapIndexedRange(map, startIdx, endIdx, hl) {
    var segments = [];
    var i = findFirstEntryIndex(map, startIdx);

    for (; i < map.length; i++) {
      var entry = map[i];
      if (entry.start >= endIdx) break;
      if (entry.node.parentElement && entry.node.parentElement.closest('mark.hl')) {
        return false; // Skip overlapping highlights
      }
      var localStart = Math.max(0, startIdx - entry.start);
      var localEnd = Math.min(entry.node.nodeValue.length, endIdx - entry.start);
      if (localEnd > localStart) {
        segments.push({ node: entry.node, start: localStart, end: localEnd });
      }
    }

    for (var s = segments.length - 1; s >= 0; s--) {
      var seg = segments[s];
      var range = document.createRange();
      range.setStart(seg.node, seg.start);
      range.setEnd(seg.node, seg.end);
      var mark = document.createElement('mark');
      mark.className = 'hl' + (hl.comment && hl.comment.trim() ? ' has-comment' : '');
      mark.setAttribute('data-highlight-id', hl.id);
      mark.setAttribute('data-color', hl.color || 'yellow');
      if (hl.renderedCommentHtml) {
        mark.setAttribute('data-comment-html', hl.renderedCommentHtml);
      }
      try {
        range.surroundContents(mark);
      } catch (_) {}
    }
    return segments.length > 0;
  }

  function applyHighlights(highlights) {
    currentHighlights = Array.isArray(highlights) ? highlights : [];
    hideHoverCard();
    unwrapHighlights();
    var root = getContentRoot();
    if (!root || currentHighlights.length === 0) return;

    var nodes = collectTextNodes(root);
    var indexed = buildFullTextIndex(nodes);
    var accepted = [];

    for (var i = 0; i < currentHighlights.length; i++) {
      var hl = currentHighlights[i];
      var idx = findBestMatch(indexed.full, hl.exact, hl.prefix || '', hl.suffix || '');
      if (idx === -1) continue;
      var start = idx;
      var end = idx + hl.exact.length;
      var overlaps = false;
      for (var j = 0; j < accepted.length; j++) {
        if (accepted[j].start < end && start < accepted[j].end) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        accepted.push({ hl: hl, start: start, end: end });
      }
    }

    // Wrap strictly back-to-front so splitting a text node never shifts earlier offsets.
    accepted.sort(function (a, b) {
      return b.start - a.start;
    });
    for (var k = 0; k < accepted.length; k++) {
      wrapIndexedRange(indexed.map, accepted[k].start, accepted[k].end, accepted[k].hl);
    }
  }

  function getSelectionContext(range) {
    var root = getContentRoot();
    if (!root) return { prefix: '', suffix: '' };
    var prefix = '';
    var suffix = '';
    try {
      var preRange = document.createRange();
      preRange.selectNodeContents(root);
      preRange.setEnd(range.startContainer, range.startOffset);
      var preText = preRange.toString();
      prefix = preText.slice(Math.max(0, preText.length - 30));

      var postRange = document.createRange();
      postRange.selectNodeContents(root);
      postRange.setStart(range.endContainer, range.endOffset);
      var postText = postRange.toString();
      suffix = postText.slice(0, 30);
    } catch (_) {}
    return { prefix: prefix, suffix: suffix };
  }

  var selTimer = null;
  var hadSelection = false;
  function handleSelectionCheck() {
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(function () {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        if (hadSelection) {
          hadSelection = false;
          postToApp({ type: 'SELECTION_CLEARED' });
        }
        return;
      }
      var range = sel.getRangeAt(0);
      var exact = range.toString();
      if (!exact || !exact.trim()) {
        if (hadSelection) {
          hadSelection = false;
          postToApp({ type: 'SELECTION_CLEARED' });
        }
        return;
      }
      var root = getContentRoot();
      if (!root || !root.contains(range.commonAncestorContainer)) {
        return;
      }
      hadSelection = true;
      var rect = range.getBoundingClientRect();
      var ctx = getSelectionContext(range);
      postToApp({
        type: 'SELECTION',
        payload: {
          exact: exact,
          prefix: ctx.prefix,
          suffix: ctx.suffix,
          rect: {
            top: rect.top || 0,
            left: rect.left || 0,
            width: rect.width || 0,
            height: rect.height || 0
          }
        }
      });
    }, 220);
  }

  document.addEventListener('selectionchange', handleSelectionCheck);
  document.addEventListener('mouseup', handleSelectionCheck);
  document.addEventListener('touchstart', function () {
    lastTouchTime = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', handleSelectionCheck);
  window.addEventListener('scroll', hideHoverCard, { passive: true });

  document.addEventListener('click', function (e) {
    var mark = e.target && e.target.closest ? e.target.closest('mark.hl[data-highlight-id]') : null;
    if (!mark) {
      hideHoverCard();
      return;
    }
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return; // User is selecting text across a highlight
    }
    e.preventDefault();
    e.stopPropagation();

    var hlId = mark.getAttribute('data-highlight-id');
    var isTouch = (lastTouchTime > 0 && Date.now() - lastTouchTime < 1000) || e.pointerType === 'touch';
    if (isTouch && mark.classList.contains('has-comment') && mark.getAttribute('data-comment-html')) {
      if (activeHoverHighlightId === hlId && hoverCard && hoverCard.style.display === 'block') {
        hideHoverCard();
      } else {
        showHoverCard(mark);
      }
    } else {
      hideHoverCard();
    }

    postToApp({
      type: 'HIGHLIGHT_TAPPED',
      highlightId: hlId,
      color: mark.getAttribute('data-color') || 'yellow'
    });
  });

  document.addEventListener('mouseover', function (e) {
    if (Date.now() - lastTouchTime < 700) return;
    var mark = e.target && e.target.closest ? e.target.closest('mark.hl.has-comment[data-comment-html]') : null;
    if (!mark) return;
    showHoverCard(mark);
  });

  document.addEventListener('mouseout', function (e) {
    if (Date.now() - lastTouchTime < 700) return;
    var mark = e.target && e.target.closest ? e.target.closest('mark.hl.has-comment') : null;
    if (mark) hideHoverCard();
  });

  function scrollToAndFlashHighlight(highlightId) {
    var marks = document.querySelectorAll('mark.hl[data-highlight-id="' + highlightId + '"]');
    if (marks.length === 0) return;
    marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    for (var i = 0; i < marks.length; i++) {
      marks[i].classList.remove('hl-flash');
      void marks[i].offsetWidth;
      marks[i].classList.add('hl-flash');
    }
  }
`;
}
