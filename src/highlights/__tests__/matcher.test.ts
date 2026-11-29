import { findHighlightRange, matchHighlights } from '../matcher';
import type { Highlight } from '../../data/types';

function makeHighlight(overrides: Partial<Highlight>): Highlight {
  return {
    id: 'h1',
    noteId: 'n1',
    color: 'yellow',
    comment: null,
    exact: 'target',
    prefix: '',
    suffix: '',
    createdAt: 1,
    ...overrides,
  };
}

describe('Highlight matching (Section 6 & 10)', () => {
  it('disambiguates repeated text using prefix and suffix context', () => {
    const text = 'alpha color beta ... gamma color delta';
    const range = findHighlightRange(text, {
      exact: 'color',
      prefix: 'gamma ',
      suffix: ' delta',
    });
    expect(range).toEqual({ start: 27, end: 32 });
  });

  it('keeps unmatched highlights as found: false and sorts matched highlights by document position', () => {
    const text = 'First sentence. Second sentence.';
    const hLater = makeHighlight({ id: 'h2', exact: 'Second', createdAt: 1 });
    const hOrphan = makeHighlight({ id: 'h3', exact: 'deleted text', createdAt: 2 });
    const hEarlier = makeHighlight({ id: 'h1', exact: 'First', createdAt: 3 });

    const matched = matchHighlights(text, [hLater, hOrphan, hEarlier]);
    expect(matched.map((m) => m.highlight.id)).toEqual(['h1', 'h2', 'h3']);
    expect(matched[0].found).toBe(true);
    expect(matched[1].found).toBe(true);
    expect(matched[2].found).toBe(false);
  });
});
