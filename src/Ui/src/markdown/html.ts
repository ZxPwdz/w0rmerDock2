// A note to look at: for the cards in the library and the panels on the desktop. Nothing a file holds is ever run, HTML in
// it shows as text.
import { colour, detect, known } from './code';
import { md, read } from './tokens';

const escape = md.utils.escapeHtml;
const { rules } = md.renderer;

function coloured(code: string, info: string) {
  const text = code.replace(/\n$/, ''), language = known(info) ?? (info ? 'plaintext' : detect(text));
  return `<pre><code>${colour(text, language).map((p) => (p.look ? `<span class="${p.look}">${escape(p.text)}</span>` : escape(p.text))).join('')}</code></pre>`;
}

rules.fence = (tokens, i) => coloured(tokens[i].content, tokens[i].info.trim());
rules.code_block = (tokens, i) => coloured(tokens[i].content, '');
rules.html_block = rules.html_inline = (tokens, i) => `<span class="raw">${escape(tokens[i].content)}</span>`;
rules.front_matter = () => '';
rules.task_list_open = () => '<ul class="tasks">';
rules.task_item_open = (tokens, i) => `<li data-checked="${tokens[i].meta!.checked}"><i class="box"></i><div>`;
rules.task_item_close = () => '</div></li>';
rules.image = (tokens, i, _options, env) => {
  const src = String(tokens[i].attrGet('src')), { picture } = env as { picture?: (src: string) => string };
  return `<img src="${escape(picture?.(src) ?? src)}" alt="${escape(tokens[i].content)}">`;
};

/** @param picture Turns the address of a picture in the note into one that can be shown here. */
export const toHtml = (text: string, picture?: (src: string) => string) => md.renderer.render(read(text), md.options, { picture });

/** Where a picture is that a note in this folder shows. Those from the web stay out: nothing here ever asks the network. */
export const pictureIn = (folder: string) => (src: string) => {
  if (/^[a-z][a-z\d+.-]*:/i.test(src)) return src;
  let path = src;
  try { path = decodeURIComponent(src); } catch { /* a "%" that is part of the name */ }
  return `note/-${encodeURIComponent(folder)}/${path.split(/[\\/]/).map(encodeURIComponent).join('/')}`;
};
