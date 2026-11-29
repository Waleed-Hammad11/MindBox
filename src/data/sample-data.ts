import { MindBoxDB } from './db-interface';

/**
 * Populates the database with sample folders and notes for testing.
 * Skips creation if top-level data already exists so repeated taps don't duplicate.
 * Returns true if sample data was inserted, false if data already existed.
 */
export async function loadSampleData(db: MindBoxDB): Promise<boolean> {
  const [existingFolders, existingNotes] = await Promise.all([
    db.getFolders(null),
    db.getNotes(null),
  ]);
  if (existingFolders.length > 0 || existingNotes.length > 0) {
    return false;
  }

  // ── Top-level: University Notes ─────────────────────────

  const uniFolder = await db.createFolder('University Notes', null);

  // ── Nested: Data Structures ─────────────────────────────

  const dsFolder = await db.createFolder('Data Structures', uniFolder.id);

  await db.createNote('Linked Lists', 'markdown', dsFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `# Linked Lists

## What is a Linked List?

A **linked list** is a linear data structure where each element (node) contains:

- A data field
- A pointer (reference) to the next node

Unlike arrays, linked list elements are **not stored contiguously** in memory.

## Types of Linked Lists

### Singly Linked List

Each node points to the next node. The last node points to \`null\`.

### Doubly Linked List

Each node has pointers to both the **next** and **previous** nodes.

### Circular Linked List

The last node points back to the first node, forming a circle.

## Basic Operations

| Operation | Time Complexity |
|-----------|----------------|
| Access    | O(n)           |
| Search    | O(n)           |
| Insert    | O(1)*          |
| Delete    | O(1)*          |

*When position is known

## Implementation in TypeScript

\`\`\`typescript
class ListNode<T> {
  value: T;
  next: ListNode<T> | null = null;

  constructor(value: T) {
    this.value = value;
  }
}

class LinkedList<T> {
  head: ListNode<T> | null = null;

  append(value: T): void {
    const node = new ListNode(value);
    if (!this.head) {
      this.head = node;
      return;
    }
    let current = this.head;
    while (current.next) {
      current = current.next;
    }
    current.next = node;
  }

  print(): void {
    let current = this.head;
    const values: T[] = [];
    while (current) {
      values.push(current.value);
      current = current.next;
    }
    console.log(values.join(' -> '));
  }
}
\`\`\`

## Key Takeaways

1. Use linked lists when you need **frequent insertions/deletions**
2. Prefer arrays when you need **random access**
3. Consider doubly linked lists for **bidirectional traversal**
`,
    });
  });

  await db.createNote('مقدمة في هياكل البيانات', 'markdown', dsFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `# مقدمة في هياكل البيانات

## ما هي هياكل البيانات؟

هياكل البيانات هي طرق منظمة لتخزين وإدارة البيانات في الحاسوب بحيث يمكن الوصول إليها وتعديلها بكفاءة.

## أنواع هياكل البيانات الأساسية

### المصفوفات (Arrays)

المصفوفة هي مجموعة من العناصر المخزنة في مواقع متتالية في الذاكرة.

- الوصول السريع إلى العناصر عبر الفهرس
- حجم ثابت في معظم اللغات
- مناسبة للبيانات المتجانسة

### القوائم المتصلة (Linked Lists)

القائمة المتصلة هي سلسلة من العُقد حيث تحتوي كل عقدة على:

1. **البيانات** - القيمة المخزنة
2. **المؤشر** - عنوان العقدة التالية

### المكدسات (Stacks)

تعمل بمبدأ **الداخل أخيراً يخرج أولاً** (LIFO):

- \`push\` - إضافة عنصر إلى القمة
- \`pop\` - إزالة عنصر من القمة
- \`peek\` - عرض عنصر القمة دون إزالته

### الطوابير (Queues)

تعمل بمبدأ **الداخل أولاً يخرج أولاً** (FIFO):

- \`enqueue\` - إضافة عنصر إلى النهاية
- \`dequeue\` - إزالة عنصر من البداية

## لماذا نتعلم هياكل البيانات؟

> اختيار هيكل البيانات المناسب يمكن أن يحسن أداء البرنامج بشكل كبير

- تحسين كفاءة الخوارزميات
- إدارة أفضل للذاكرة
- أساس لفهم قواعد البيانات وأنظمة التشغيل
`,
    });
  });

  // ── Nested: Web Development ─────────────────────────────

  const webFolder = await db.createFolder('Web Development', uniFolder.id);

  await db.createNote('HTML Basics', 'html', webFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `<h1>HTML Basics</h1>

<h2>What is HTML?</h2>
<p><strong>HTML</strong> (HyperText Markup Language) is the standard markup language for creating web pages. It describes the <em>structure</em> of a web page using a series of elements.</p>

<h2>Document Structure</h2>
<p>Every HTML document follows this basic structure:</p>

<pre><code>&lt;!DOCTYPE html&gt;
&lt;html lang="en"&gt;
&lt;head&gt;
    &lt;meta charset="UTF-8"&gt;
    &lt;title&gt;Page Title&lt;/title&gt;
&lt;/head&gt;
&lt;body&gt;
    &lt;h1&gt;Hello World&lt;/h1&gt;
    &lt;p&gt;This is a paragraph.&lt;/p&gt;
&lt;/body&gt;
&lt;/html&gt;</code></pre>

<h2>Common Elements</h2>
<table>
  <thead>
    <tr><th>Element</th><th>Purpose</th><th>Example</th></tr>
  </thead>
  <tbody>
    <tr><td><code>&lt;h1&gt;-&lt;h6&gt;</code></td><td>Headings</td><td>Section titles</td></tr>
    <tr><td><code>&lt;p&gt;</code></td><td>Paragraph</td><td>Body text</td></tr>
    <tr><td><code>&lt;a&gt;</code></td><td>Anchor/Link</td><td>Navigation</td></tr>
    <tr><td><code>&lt;img&gt;</code></td><td>Image</td><td>Photos, icons</td></tr>
    <tr><td><code>&lt;ul&gt;/&lt;ol&gt;</code></td><td>Lists</td><td>Bullet/numbered</td></tr>
    <tr><td><code>&lt;div&gt;</code></td><td>Division</td><td>Layout container</td></tr>
  </tbody>
</table>

<h2>Semantic HTML</h2>
<p>Semantic elements clearly describe their meaning:</p>
<ul>
  <li><code>&lt;header&gt;</code> – Page or section header</li>
  <li><code>&lt;nav&gt;</code> – Navigation links</li>
  <li><code>&lt;main&gt;</code> – Main content</li>
  <li><code>&lt;article&gt;</code> – Self-contained content</li>
  <li><code>&lt;footer&gt;</code> – Page or section footer</li>
</ul>

<h3>Why Semantic HTML Matters</h3>
<ol>
  <li>Improves <strong>accessibility</strong> for screen readers</li>
  <li>Better <strong>SEO</strong> rankings</li>
  <li>Easier to <strong>maintain</strong> and understand</li>
</ol>
`,
    });
  });

  await db.createNote('CSS Tables & Callouts', 'markdown', webFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `# CSS Tables & Callouts

## CSS Selectors Reference

| Selector | Example | Description |
|----------|---------|-------------|
| Element  | \`p\`     | Selects all \`<p>\` elements |
| Class    | \`.btn\`  | Selects elements with class "btn" |
| ID       | \`#nav\`  | Selects element with id "nav" |
| Universal | \`*\`    | Selects all elements |
| Descendant | \`div p\` | Selects \`<p>\` inside \`<div>\` |
| Child    | \`ul > li\` | Selects direct child \`<li>\` of \`<ul>\` |
| Adjacent | \`h2 + p\` | Selects \`<p>\` right after \`<h2>\` |

## Box Model

| Property | Description | Default |
|----------|-------------|---------|
| \`margin\`   | Space outside border | 0 |
| \`border\`   | Border around padding | none |
| \`padding\`  | Space inside border | 0 |
| \`content\`  | The actual content | auto |

> [!note]
> When using \`box-sizing: border-box\`, the width and height include padding and border, making layout calculations much simpler.

## Flexbox Quick Reference

| Property | Values | Use |
|----------|--------|-----|
| \`display\` | \`flex\` | Enable flexbox |
| \`flex-direction\` | \`row\`, \`column\` | Main axis |
| \`justify-content\` | \`center\`, \`space-between\` | Main axis alignment |
| \`align-items\` | \`center\`, \`stretch\` | Cross axis alignment |
| \`flex-wrap\` | \`wrap\`, \`nowrap\` | Line wrapping |

> [!gold]
> **Pro tip:** Use \`gap\` instead of margins between flex children. It's cleaner and doesn't require removing margins on the first/last child.

## Grid vs Flexbox

| Feature | Flexbox | Grid |
|---------|---------|------|
| Dimension | 1D (row OR column) | 2D (rows AND columns) |
| Use case | Navigation, toolbars | Full page layouts |
| Alignment | Along main/cross axis | Both axes simultaneously |
| Item sizing | Based on content | Based on track definition |

> [!note]
> Use Flexbox for components and one-dimensional layouts. Use Grid for page-level layouts and when you need control over both rows and columns simultaneously.

## Responsive Design Breakpoints

| Breakpoint | Width | Target |
|------------|-------|--------|
| xs | < 576px | Phones (portrait) |
| sm | ≥ 576px | Phones (landscape) |
| md | ≥ 768px | Tablets |
| lg | ≥ 992px | Desktops |
| xl | ≥ 1200px | Large desktops |

> [!gold]
> **Mobile first!** Always write your base CSS for mobile, then use \`min-width\` media queries to add styles for larger screens. This results in less CSS and better performance on mobile devices.
`,
    });
  });

  // ── Top-level: Personal ─────────────────────────────────

  const personalFolder = await db.createFolder('Personal', null);

  await db.createNote('Daily Journal / يوميات', 'markdown', personalFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `# Daily Journal / يوميات

## November 28, 2026

Today was a productive day! I managed to finish the first three chapters of my algorithms textbook.

### ملاحظات اليوم

بدأت اليوم بمراجعة الفصل الأول من كتاب الخوارزميات. الموضوعات التي غطيتها:

1. **تحليل التعقيد الزمني** - Time Complexity Analysis
2. **تحليل التعقيد المكاني** - Space Complexity Analysis
3. **أمثلة عملية** - Practical Examples

### Mixed Notes

I need to remember these important concepts:

- **Big O Notation**: يصف الحد الأعلى لتعقيد الخوارزمية
- **Omega Notation**: يصف الحد الأدنى
- **Theta Notation**: يصف التعقيد الدقيق

### قائمة المهام / To-Do List

- [x] Read Chapter 1 - قراءة الفصل الأول
- [x] Complete exercises - حل التمارين
- [ ] Review linked lists - مراجعة القوائم المتصلة
- [ ] Start Chapter 4 - بدء الفصل الرابع
- [ ] Meet with study group - الاجتماع مع مجموعة الدراسة

### Favorite Quote / اقتباس مفضل

> "The only way to learn a new programming language is by writing programs in it."
> — Dennis Ritchie

> "الطريقة الوحيدة لتعلم لغة برمجة جديدة هي بكتابة البرامج بها."
`,
    });
  });

  await db.createNote('Study Plan', 'markdown', personalFolder.id).then(async (note) => {
    await db.updateNote(note.id, {
      content: `# Study Plan — Fall 2026

## Overview

This document outlines my study plan for the fall semester, covering all major courses and milestones.

## Course Schedule

### Data Structures & Algorithms

- **Instructor:** Dr. Smith
- **Schedule:** Mon/Wed 10:00-11:30
- **Textbook:** Introduction to Algorithms (CLRS)

### Web Development

- **Instructor:** Prof. Johnson
- **Schedule:** Tue/Thu 14:00-15:30
- **Textbook:** Learning Web Design

### Database Systems

- **Instructor:** Dr. Ahmed
- **Schedule:** Mon/Wed 14:00-15:30
- **Textbook:** Database System Concepts

## Weekly Study Schedule

| Day | Morning | Afternoon | Evening |
|-----|---------|-----------|---------|
| Monday | DS&A Lecture | DB Lecture | Review notes |
| Tuesday | Self-study | Web Dev Lecture | Lab work |
| Wednesday | DS&A Lecture | DB Lecture | Problem sets |
| Thursday | Self-study | Web Dev Lecture | Project work |
| Friday | Review all subjects | Group study | Rest |

## Milestones & Deadlines

### October

- Assignment 1: Sorting Algorithms (Oct 5)
- Quiz 1: HTML & CSS (Oct 12)
- Midterm: Database Systems (Oct 20)

### November

- Project 1: Linked List Implementation (Nov 3)
- Assignment 2: Tree Traversals (Nov 10)
- Midterm: Data Structures (Nov 15)

### December

- Final Project: Full-Stack Web App (Dec 1)
- Final Exam: Database Systems (Dec 8)
- Final Exam: Data Structures (Dec 12)
- Final Exam: Web Development (Dec 15)

## Study Techniques

### Active Recall

1. Read the material once
2. Close the book
3. Write down everything you remember
4. Check what you missed
5. Repeat

### Spaced Repetition

- Review new material after **1 day**
- Review again after **3 days**
- Then after **1 week**
- Then after **2 weeks**
- Finally after **1 month**

## Resources

### Online Platforms

- LeetCode for algorithm practice
- MDN Web Docs for web development
- PostgreSQL documentation for database queries

### Study Groups

- **DS&A Group:** Meets Wednesdays at 16:00
- **Web Dev Group:** Meets Fridays at 14:00

## Goals for This Semester

1. Maintain GPA above 3.5
2. Complete all assignments on time
3. Build a portfolio project
4. Contribute to an open-source project
5. Attend at least 2 tech meetups
`,
    });
  });

  return true;
}
