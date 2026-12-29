import { memo, useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { call } from '../api';

marked.setOptions({ gfm: true, breaks: false });
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener'); }
  if (node.tagName === 'IMG') { const src = node.getAttribute('src') || ''; if (!/^(https?:|data:image\/)/.test(src)) node.removeAttribute('src'); }
});

function render(text: string) {
  const html = marked.parse(text, { async: false }) as string;
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'script'], FORBID_ATTR: ['style'] })
    .replace(/<pre>/g, '<pre><button class="copybtn" data-copy>Copy</button>');
}

export const Markdown = memo(function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  // While streaming, re-parse at most per batch (deltas are already batched by main at ~40ms).
  const html = useMemo(() => render(text || ''), [text]);
  return (
    <div className={`md ${streaming ? 'cursor' : ''}`} dangerouslySetInnerHTML={{ __html: html }}
      onClick={e => {
        const t = e.target as HTMLElement;
        if (t.dataset.copy !== undefined) { const code = t.parentElement?.querySelector('code')?.textContent || ''; call('clipboard.write', code); t.textContent = 'Đã chép'; setTimeout(() => (t.textContent = 'Copy'), 1200); }
        const a = t.closest('a'); if (a) {
          e.preventDefault(); const href = a.getAttribute('href') || '';
          if (/^https?:/i.test(href)) call('shell.openExternal', href);
          else { const p = decodeURIComponent(href.replace(/^file:\/\//, '')); call('file.open', p).catch(() => call('file.reveal', p)).catch(() => alert('Không mở được: ' + p)); }
        }
      }} />
  );
});
