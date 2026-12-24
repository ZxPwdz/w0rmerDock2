import { expect, it } from 'vitest';
import { toHtml } from './html';

it('shows a note', () => {
  expect(toHtml('# Hi\n\n- [x] done\n- [ ] not\n')).toBe('<h1>Hi</h1>\n<ul class="tasks"><li data-checked="true"><i class="box"></i><div>done</div></li><li data-checked="false"><i class="box"></i><div>not</div></li></ul>\n');
  expect(toHtml('```js\nconst x\n```')).toContain('<span class="hljs-keyword">const</span>');
  expect(toHtml('| a |\n|---|\n| b |')).toContain('<td>b</td>');
  expect(toHtml('![Cat](pictures/a.png)', (src) => `note/-/${src}`)).toContain('<img src="note/-/pictures/a.png" alt="Cat">');
});

it('never runs what a file holds', () => {
  const html = toHtml('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n![x"onerror="y](z.png)\n\nx <b onclick=y>z</b>\n\n```"><script>\na\n```');
  expect(html).not.toMatch(/<script|<img src=x|href="javascript|<b |"onerror="/);
});
