// Small community strip at the bottom of Home: links to NEXORA's own community pages (Facebook group, Zalo,
// Telegram, Discord…). Links are set by the author in "Sửa link" and stored locally; nothing is fetched.
import { useEffect, useState } from 'react';
import { call } from '../api';
import { Icon } from './Icon';
import { askText, toast, showMenu } from './ui';
import { openFeedback } from './Contact';
import { set } from '../state';

type L = { name: string; url: string };
const KIND: [RegExp, string, string][] = [
  [/facebook\.com|fb\.com|fb\.me/i, 'Facebook', '#1877f2'], [/zalo\.me|zalo/i, 'Zalo', '#0068ff'], [/t\.me|telegram/i, 'Telegram', '#26a5e4'],
  [/discord/i, 'Discord', '#5865f2'], [/youtube|youtu\.be/i, 'YouTube', '#ff0033'], [/tiktok/i, 'TikTok', '#ee1d52'], [/github/i, 'GitHub', '#8b949e'],
];
const kindOf = (u: string) => KIND.find(([re]) => re.test(u)) || [null, 'Web', '#7a8cff'];

export function Community() {
  const [links, setLinks] = useState<L[]>([]);
  useEffect(() => { call('settings.get', 'community.links', []).then(v => setLinks(v || [])); }, []);
  const save = async (next: L[]) => { setLinks(next); await call('settings.set', 'community.links', next); };
  const add = async () => {
    const url = (await askText('Link trang cộng đồng (Facebook group, Zalo, Telegram, Discord…)', 'https://'))?.trim();
    if (!url || !/^https?:\/\/\S+\.\S+/.test(url)) return url && toast('Link phải bắt đầu bằng https://', true);
    const name = (await askText('Tên hiển thị', kindOf(url)[1]))?.trim() || kindOf(url)[1];
    save([...links, { name, url }]);
  };
  return (
    <div className="community">
      <span className="cm-h"><Icon n="chat" s={13} />Cộng đồng NEXORA</span>
      {links.map((l, i) => { const [, , c] = kindOf(l.url); return (
        <button key={i} className="cm-link" style={{ ['--c' as any]: c }} title={l.url} onClick={() => call('shell.openExternal', l.url)}
          onContextMenu={e => { e.preventDefault(); showMenu(e as any, [{ label: 'Xoá link này', icon: 'trash', danger: true, onClick: () => save(links.filter((_, j) => j !== i)) }]); }}>
          <i /><span className="notr">{l.name}</span><Icon n="ext" s={11} />
        </button>); })}
      {!links.length && <span className="muted small">Chưa có link nhóm nào.</span>}
      <button className="linkbtn small" onClick={add}>+ Thêm link</button>
      <span className="spacer" />
      <button className="ghost sm" onClick={() => set({ page: 'community' })}><Icon n="chat" s={12} />Phòng chat</button>
      <button className="linkbtn small" onClick={() => openFeedback()}>Góp ý cho tác giả</button>
    </div>
  );
}
