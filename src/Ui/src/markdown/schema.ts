// What a note can hold. All of it can be written in Markdown, or it would be gone after saving.
import { Mark, Node, type Extensions } from '@tiptap/core';
import { Code } from '@tiptap/extension-code';
import { CodeBlock } from '@tiptap/extension-code-block';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { StarterKit } from '@tiptap/starter-kit';

/** HTML in a Markdown file. It is shown as it is written and never run, and it is still there after saving. */
export const RawBlock = Node.create({
  name: 'rawBlock', group: 'block', content: 'text*', marks: '', code: true, defining: true,
  parseHTML: () => [{ tag: 'pre[data-raw]', preserveWhitespace: 'full', priority: 60 }],
  renderHTML: () => ['pre', { 'data-raw': '' }, 0],
});

export const Raw = Mark.create({
  name: 'raw', excludes: '_', inclusive: false, code: true,
  parseHTML: () => [{ tag: 'span[data-raw]' }],
  renderHTML: () => ['span', { 'data-raw': '' }, 0],
});

export const Image = Node.create<{ find: (src: string) => string }>({
  name: 'image', group: 'inline', inline: true, draggable: true,
  addOptions: () => ({ find: (src) => src }),
  addAttributes: () => ({ src: { default: null }, alt: { default: null }, title: { default: null } }),
  parseHTML: () => [{ tag: 'img[src]:not([src^="data:"])' }],
  renderHTML({ node }) { return ['img', { ...node.attrs, src: this.options.find(node.attrs.src ?? '') }]; },
});

const web = /^(https?|mailto):/i;

/** With a code block and pictures of the editor's own, if it has some. */
export const kit = ({ codeBlock = CodeBlock, image = Image }: { codeBlock?: typeof CodeBlock; image?: typeof Image } = {}): Extensions => [
  StarterKit.configure({
    underline: false, // Markdown has none
    code: false, codeBlock: false,
    link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https', shouldAutoLink: (url) => web.test(url), HTMLAttributes: { target: null, rel: null } },
    dropcursor: { color: 'var(--accent)', width: 2 },
  }),
  Code.extend({ excludes: 'raw', priority: 1 }), // may be bold or a link as well, and always is the innermost
  codeBlock.configure({ enableTabIndentation: true, tabSize: 4 }),
  TaskList, TaskItem.configure({ nested: true }),
  Table.configure({ resizable: false }), TableRow, TableHeader.extend({ content: 'paragraph+' }), TableCell.extend({ content: 'paragraph+' }),
  RawBlock, Raw, image,
];
