import { FakeDB } from '../../data/fake-db';
import { matchHighlights } from '../matcher';
import { renderNoteToHTML } from '../../reader/template';
import { renderNoteBody, renderCommentToHtml } from '../../domain/markdown';
import { darkTheme } from '../../theme';

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '');
}

describe('Highlights end-to-end flow (FR-50 to FR-56)', () => {
  it('saves, updates color/comment, deletes, and cascades with notes in Markdown and HTML', async () => {
    const db = new FakeDB();
    await db.initialize();

    const mdNote = await db.createNote('Algorithms', 'markdown', null);
    await db.updateNote(mdNote.id, {
      content: 'Binary search runs in $O(\\log n)$ time on sorted arrays.',
    });

    const htmlNote = await db.createNote('HTML Lecture', 'html', null);
    await db.updateNote(htmlNote.id, {
      content: '<p>DOM selection works in HTML notes too.</p><script>evil()</script>',
    });

    const h1 = await db.createHighlight({
      noteId: mdNote.id,
      color: 'yellow',
      comment: null,
      exact: 'Binary search',
      prefix: '',
      suffix: ' runs in',
    });

    const h2 = await db.createHighlight({
      noteId: htmlNote.id,
      color: 'pink',
      comment: 'Check **time** $\\frac{1}{2}$',
      exact: 'DOM selection',
      prefix: '',
      suffix: ' works in HTML',
    });

    await db.updateHighlight(h1.id, {
      color: 'blue',
      comment: 'Important complexity note',
    });

    const mdHighlights = await db.getHighlights(mdNote.id);
    expect(mdHighlights).toHaveLength(1);
    expect(mdHighlights[0].color).toBe('blue');
    expect(mdHighlights[0].comment).toBe('Important complexity note');

    // Render Markdown note with highlights & check embedded comment HTML
    const loadedMd = (await db.getNote(mdNote.id))!;
    const renderedMdPage = renderNoteToHTML(loadedMd, darkTheme, {
      highlights: mdHighlights,
    });
    expect(renderedMdPage).toContain('Important complexity note');
    expect(renderedMdPage).toContain('Binary search');

    // Render HTML note safely with highlights (FR-56, FR-21)
    const htmlHighlights = await db.getHighlights(htmlNote.id);
    const loadedHtml = (await db.getNote(htmlNote.id))!;
    const renderedHtmlPage = renderNoteToHTML(loadedHtml, darkTheme, {
      highlights: htmlHighlights,
    });
    expect(renderedHtmlPage).not.toContain('evil()');
    expect(renderedHtmlPage).toContain('DOM selection');
    expect(renderCommentToHtml(h2.comment!)).toContain('<strong>time</strong>');
    expect(renderCommentToHtml(h2.comment!)).toContain('class="m-frac"');

    // Deleting highlight works
    await db.deleteHighlight(h1.id);
    expect(await db.getHighlights(mdNote.id)).toEqual([]);

    // Deleting note cascades highlights
    await db.deleteNote(htmlNote.id);
    expect(await db.getHighlights(htmlNote.id)).toEqual([]);
  });

  it('retains highlights as unmatched when note content is edited', async () => {
    const db = new FakeDB();
    await db.initialize();
    const note = await db.createNote('Edited Note', 'markdown', null);
    await db.updateNote(note.id, { content: 'Original phrase here.' });

    await db.createHighlight({
      noteId: note.id,
      color: 'green',
      comment: 'Keep me even if edited',
      exact: 'Original phrase',
      prefix: '',
      suffix: ' here.',
    });

    await db.updateNote(note.id, { content: 'Completely rewritten text.' });
    const updated = (await db.getNote(note.id))!;
    const highlights = await db.getHighlights(note.id);
    const plain = stripTags(renderNoteBody(updated));

    const matched = matchHighlights(plain, highlights);
    expect(matched).toHaveLength(1);
    expect(matched[0].found).toBe(false);
    expect(matched[0].highlight.comment).toBe('Keep me even if edited');
  });
});
