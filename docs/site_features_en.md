---
tags: [website, features, reading-tools]
---

# Site Features

## Core Idea

A single, self-contained HTML reading page in an Obsidian look, with study tools: a tree index, persistent highlights and comments, themes, and Markdown copy/export.

> [!note] This document was written by reading the page's code. It was not tested in a real browser, so try the sensitive buttons yourself (PDF and New tab).

---

## Feature Map

```mermaid
mindmap
  root((The Site))
    Interface
      6 themes
      Font size
      Direction
      Reading progress
    Index
      Tree
      Depth
      Resize
      Copy section
    Comments
      Highlights
      Hover
      Notes panel
      4-mode editor
      Markdown and LaTeX
    Export
      Copy MD
      Download md
      HTML
      PDF
    Mobile
```

---

## 1. Interface and Look

| Feature | Description |
|---|---|
| Header | Gradient title with quick-jump chips and page stats |
| Reading progress | A thin bar at the top showing how far you have read |
| Nav bar | Glass-style bar with icons; icons only on phones |
| Themes | Obsidian Dark, Light, Sepia, Nord, Dracula, Solarized Dark (remembered) |
| Font size | `A−`, `A+` and `↺`, from 70% to 220% |
| Direction | Default, RTL, LTR, Mixed (auto direction per paragraph) |

> [!tip] Choose **Mixed** when your text mixes Arabic and English.

## 2. Index

- Heading tree with 3 levels.
- ▾/▸ arrow to collapse or expand any branch, plus ⊟ and ⊞ to collapse or expand all.
- **Depth 1/2/3** to choose how deep the index goes.
- The section you are reading is highlighted; if it is collapsed, the nearest visible parent is highlighted.
- ✕ closes the index and ☰ Index opens it.
- Drag its edge with the mouse to make it smaller or larger (180 to 640 px); double-click resets it.
- ⧉ next to each heading copies that section as Markdown.
- Collapse state, depth and width are remembered.

## 3. Highlights and Comments

### Basics

1. Select any text and a bar with 4 colors appears (yellow, green, blue, pink).
2. Click a color to highlight, or 💬 to add a comment.
3. Click a highlighted text to edit its comment, change its color, or delete it.
4. Text with a comment gets a dotted underline.
5. Hovering over it shows a card with the comment rendered as Markdown.

### 📝 Notes panel

- All notes, in the same order as in the page.
- Buttons per note: Go to, Edit, ⤢ Open, Delete.
- Copy notes button copies the notes as Markdown.

### Comment editor (4 modes)

| Mode | Description |
|---|---|
| Mini | Small window you can drag and resize |
| Split | Panel docked beside the page, with a draggable edge |
| Full page | Full-screen editor |
| New tab | A new browser tab that sends the saved text back to the page |

- View: **Edit**, **Both** or **Preview** (live preview styled like the page).
- Existing comments autosave; a new comment is saved with Save or when you close the editor.
- Shortcuts: `Ctrl/Cmd + Enter` to save, `Esc` to close Split and Full.
- If New tab is blocked, it opens Full page instead.

### Markdown and LaTeX in comments

- `#` headings, **bold**, *italic*, ~~strike~~, `==highlight==`.
- Inline code and code blocks, quotes and callouts, nested lists, tables, http/https links.
- HTML is escaped for safety.
- Math between `$...$` or `$$...$$`: fractions `\frac`, roots `\sqrt`, `\bar`, superscripts and subscripts, Greek letters, and symbols (≤ ≥ ≈ ∑ ∞ and more).

### Saving

- In the browser, automatically.
- If you are signed in to Claude, also in your account, private to you.
- The Notes panel shows where your notes are currently saved.

> [!warning] Highlights are anchored to text positions in the page. If the page text itself changes, old highlights may be skipped.

## 4. Copy and Export

### Markdown

| Action | Where |
|---|---|
| Copy the whole page | **📋 Copy MD** button |
| Copy the whole page with embedded images | Export, then Copy Markdown + embedded images |
| Download a `.md` file with images | Export, then Download .md |
| Copy selected text | **MD** button in the selection bar |
| Copy a whole section | ⧉ in the index |

What the output looks like:

- `#` headings, nested lists, tables, boxes as callouts (`[!note]` and `[!tip]`).
- Highlights as `==text==`.
- Comments as footnotes (`[^c1]`) that keep their formatting.
- Figures as `![caption](data:...)`, or `*[Figure: caption]*` without images.

### HTML and PDF

- **Save as HTML:** a standalone file with the same theme and index; highlights stay and comments show on hover.
- **Save as PDF:** opens the print dialog; choose Save as PDF. Dark colors are kept.
- Downloads work inside Claude and outside it.

## 5. Mobile and Touch

- The selection bar sits at the bottom center, with bigger buttons.
- The small comment popup takes the full screen width.
- The editor (Mini and Split) opens full-screen.
- Input fields use 16 px text so iOS does not zoom.
- Tapping outside closes the side panels.
- Safe-area support for notched phones.

---

## Common Mistakes

> [!warning] Things to watch for
> - PDF via print and New tab may be blocked inside claude.ai; open the HTML file directly in your browser instead.
> - Saving to your account requires being signed in.
> - Copying Markdown with images produces a large result.

## Related Concepts

- [[Obsidian]] for opening exported `.md` files with `==highlight==` and callouts.
- Markdown footnotes for comments.
- Print stylesheets for PDF export.

## Summary

- 6 themes, font scaling, RTL/LTR/Mixed direction, reading progress.
- Tree index with depth, collapse, resize, and section copy.
- 4-color highlights and comments that show on hover and are saved.
- 4-mode comment editor with Markdown, LaTeX and live preview.
- Copy and export: Markdown, HTML and PDF.
- Full mobile support.
