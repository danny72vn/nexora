// Hướng dẫn sử dụng: one section per feature, each with a small drawn illustration of the screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { set } from '../state';
import { Icon } from '../components/Icon';

const C = { bg: '#1a1b1e', panel: '#232428', line: '#34363b', text: '#e6e6e8', dim: '#8a8c93', acc: '#6b8cff', ok: '#3fb97b', claude: '#d97757', codex: '#10a37f', warn: '#e0a23a' };
const T = (p: { x: number; y: number; s?: number; c?: string; w?: number; a?: 'start' | 'middle' | 'end'; children: ReactNode }) => <text x={p.x} y={p.y} fontSize={p.s || 11} fill={p.c || C.text} fontWeight={p.w || 400} textAnchor={p.a || 'start'} fontFamily="-apple-system, system-ui, sans-serif">{p.children}</text>;
const Box = (p: { x: number; y: number; w: number; h: number; r?: number; f?: string; s?: string; dash?: boolean }) => <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 8} fill={p.f || C.panel} stroke={p.s || C.line} strokeDasharray={p.dash ? '4 3' : undefined} />;
const Arrow = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => <g><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.acc} strokeWidth={2} markerEnd="url(#ah)" className="g-flow" /></g>;
const Defs = () => <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill={C.acc} /></marker></defs>;
const Pulse = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => <rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx={9} fill="none" stroke={C.acc} strokeWidth={2} className="g-pulse" />;
const Svg = ({ children, h = 220 }: { children: ReactNode; h?: number }) => <svg viewBox={`0 0 560 ${h}`} className="guide-svg"><Defs /><rect width="560" height={h} rx="12" fill={C.bg} />{children}</svg>;

function IllTopbar() {
  const tabs = ['⌂', 'Trò chuyện', 'Claude Code', 'Codex', 'AI Monitor', 'Thành phẩm', 'Sổ tay', '···'];
  let x = 16;
  return <Svg h={150}>
    <Box x={8} y={14} w={544} h={40} r={10} />
    {tabs.map((t, i) => { const w = t.length * 6.4 + 18; const el = <g key={i}><Box x={x} y={22} w={w} h={24} r={6} f={i === 2 ? '#2a3150' : C.panel} s={i === 2 ? C.acc : 'transparent'} /><T x={x + w / 2} y={38} a="middle" c={i === 2 ? C.text : C.dim}>{t}</T></g>; x += w + 4; return el; })}
    <Pulse x={x - 26} y={22} w={22} h={24} />
    <T x={16} y={84} c={C.dim}>Mỗi tab là một khu làm việc. Bấm ··· để mở mục đang ẩn,</T>
    <T x={16} y={102} c={C.dim}>hoặc chọn "Hiện trên thanh trên" để bật/tắt từng tab cho gọn.</T>
    <T x={16} y={128} c={C.acc} w={600}>Màn hình hẹp: tab tự thu về chỉ còn icon, rê chuột để xem tên.</T>
  </Svg>;
}
function IllAccounts() {
  return <Svg h={200}>
    <T x={16} y={28} w={600}>Cài đặt › Tài khoản</T>
    {[['Claude Code — Mặc định', C.claude, 'Đã kết nối'], ['Claude - Brand (Acc A)', C.claude, 'Đã kết nối'], ['Kling', '#7b5cff', 'Cần đăng nhập']].map(([n, c, st], i) => <g key={i}>
      <Box x={16} y={40 + i * 42} w={528} h={34} />
      <circle cx={34} cy={57 + i * 42} r={8} fill={c} />
      <T x={50} y={61 + i * 42}>{n}</T>
      <T x={330} y={61 + i * 42} c={st === 'Đã kết nối' ? C.ok : C.warn}>● {st}</T>
      {i === 2 && <><Box x={440} y={46 + i * 42} w={70} h={22} r={6} f="#2a3150" s={C.acc} /><T x={475} y={61 + i * 42} a="middle">Đăng nhập</T><Box x={514} y={46 + i * 42} w={22} h={22} r={6} /><T x={525} y={61 + i * 42} a="middle" c={C.dim}>↻</T><Pulse x={514} y={46 + i * 42} w={22} h={22} /></>}
    </g>)}
    <T x={16} y={186} c={C.dim}>Mỗi tài khoản có hồ sơ riêng, không lẫn cá nhân với công ty. Đăng nhập xong mà chưa đổi → bấm ↻.</T>
  </Svg>;
}
function IllNotes() {
  return <Svg h={230}>
    <Box x={16} y={16} w={300} h={110} />
    <T x={30} y={40} c={C.dim} s={10}>Câu trả lời của Claude</T>
    <rect x={30} y={50} width={250} height={8} rx={4} fill={C.line} /><rect x={30} y={66} width={210} height={8} rx={4} fill="#3b4a8a" /><rect x={30} y={82} width={230} height={8} rx={4} fill="#3b4a8a" /><rect x={30} y={98} width={150} height={8} rx={4} fill={C.line} />
    <Box x={226} y={22} w={82} h={20} r={6} f="#2a3150" s={C.acc} /><T x={267} y={36} a="middle" s={10}>🔖 Lưu sổ tay</T><Pulse x={226} y={22} w={82} h={20} />
    <T x={30} y={120} c={C.acc} s={10}>bôi đen = chỉ lưu đoạn chọn</T>
    <Arrow x1={320} y1={70} x2={370} y2={70} />
    <Box x={376} y={16} w={168} h={110} />
    <T x={388} y={38} w={600}>Hook mở bằng câu hỏi</T>
    <Box x={388} y={48} w={44} h={18} r={9} f="#2a3150" /><T x={410} y={61} a="middle" s={10}>#hook</T>
    <Box x={436} y={48} w={68} h={18} r={9} f="#2a3150" /><T x={470} y={61} a="middle" s={10}>#brand</T>
    <rect x={388} y={76} width={140} height={7} rx={3} fill={C.line} /><rect x={388} y={90} width={110} height={7} rx={3} fill={C.line} />
    <T x={388} y={116} c={C.dim} s={10}>file .md · mở bằng Obsidian</T>
    <Arrow x1={460} y1={130} x2={460} y2={160} />
    <Box x={330} y={164} w={214} h={44} f="#1f2a24" s={C.ok} />
    <T x={346} y={184} c={C.ok} w={600}>✦ Tạo skill từ ghi chú</T>
    <T x={346} y={200} c={C.dim} s={10}>agent tự đọc bài học ở phiên sau</T>
    <T x={16} y={156} c={C.dim}>1. Rê chuột vào câu trả lời → 🔖</T>
    <T x={16} y={176} c={C.dim}>2. Đặt tiêu đề, gắn tag → Lưu</T>
    <T x={16} y={196} c={C.dim}>3. Sổ tay: tìm, lọc tag, sửa, gộp</T>
  </Svg>;
}
function IllPrompts() {
  return <Svg h={230}>
    <Box x={16} y={16} w={250} h={96} />
    <T x={30} y={38} w={600}>Mẫu: Hook sản phẩm</T>
    <T x={30} y={60} c={C.dim} s={10.5}>Viết 5 hook cho</T><Box x={112} y={48} w={92} h={18} r={5} f="#3a2f14" s={C.warn} /><T x={158} y={61} a="middle" s={10} c={C.warn}>{'{{sản phẩm}}'}</T>
    <T x={30} y={84} c={C.dim} s={10.5}>nhấn mạnh</T><Box x={86} y={72} w={62} h={18} r={5} f="#3a2f14" s={C.warn} /><T x={117} y={85} a="middle" s={10} c={C.warn}>{'{{USP}}'}</T>
    <Arrow x1={270} y1={64} x2={312} y2={64} />
    <Box x={318} y={16} w={226} h={96} />
    <T x={332} y={36} c={C.dim} s={10}>sản phẩm</T><Box x={332} y={42} w={196} h={20} r={5} f={C.bg} /><T x={340} y={56} s={10.5}>Siena Aveline</T>
    <T x={332} y={78} c={C.dim} s={10}>USP</T><Box x={332} y={84} w={196} h={20} r={5} f={C.bg} /><T x={340} y={98} s={10.5}>chống trộm, gọn tay</T>
    <Arrow x1={430} y1={116} x2={430} y2={142} />
    <Box x={16} y={148} w={528} h={56} r={12} />
    <T x={32} y={172} s={10.5}>Viết 5 hook cho Siena Aveline, nhấn mạnh chống trộm, gọn tay</T>
    <Box x={32} y={180} w={22} h={18} r={5} /><T x={43} y={193} a="middle" s={10} c={C.dim}>⌘</T>
    <Box x={58} y={180} w={22} h={18} r={5} f="#2a3150" s={C.acc} /><T x={69} y={193} a="middle" s={11}>☰</T><Pulse x={58} y={180} w={22} h={18} />
    <T x={90} y={193} s={10} c={C.acc}>nút Mẫu prompt trong khung chat</T>
  </Svg>;
}
function IllMedia() {
  return <Svg h={220}>
    {[0, 1, 2, 3].map(i => <g key={i}>
      <Box x={16 + i * 70} y={16} w={62} h={84} r={6} f="#000" s={i === 1 || i === 3 ? C.acc : C.line} />
      <polygon points={`${40 + i * 70},48 ${40 + i * 70},68 ${56 + i * 70},58`} fill={C.dim} />
      {(i === 1 || i === 3) && <><rect x={60 + i * 70} y={20} width={14} height={14} rx={3} fill={C.acc} /><T x={67 + i * 70} y={31} a="middle" s={10}>✓</T></>}
      <T x={18 + i * 70} y={114} s={9} c={C.dim}>v{i + 1}.mp4</T>
    </g>)}
    <Arrow x1={300} y1={58} x2={334} y2={58} />
    <Box x={340} y={16} w={204} h={110} />
    <Box x={350} y={26} w={88} h={72} r={6} f="#000" /><Box x={446} y={26} w={88} h={72} r={6} f="#000" />
    <T x={394} y={66} a="middle" c={C.dim} s={10}>v2</T><T x={490} y={66} a="middle" c={C.dim} s={10}>v4</T>
    <Box x={350} y={104} w={120} h={16} r={4} f="#2a3150" /><T x={410} y={116} a="middle" s={9.5}>▶ Phát cùng lúc</T>
    <T x={16} y={150} c={C.dim}>Chọn thư mục làm việc → thấy mọi video/ảnh/âm thanh, mới nhất trước.</T>
    <T x={16} y={170} c={C.dim}>Rê chuột = xem thử · bấm = xem lớn (← → chuyển file) · tích 2 file = so sánh.</T>
    <T x={16} y={190} c={C.acc}>File do agent tạo có nút "Mở chat tạo file" để quay lại đúng cuộc trò chuyện.</T>
  </Svg>;
}
function IllHome() {
  return <Svg h={190}>
    {[['Đang kết nối', '9/11', C.ok], ['Phiên đang chạy', '1', C.text], ['Chat hôm nay', '7', C.text], ['Token tháng', '1.6 tỷ', C.text]].map(([l, v, c], i) => <g key={i}><Box x={16 + i * 133} y={16} w={125} h={52} /><T x={26 + i * 133} y={34} c={C.dim} s={10}>{l}</T><T x={26 + i * 133} y={58} s={17} w={700} c={c}>{v}</T></g>)}
    <Box x={16} y={78} w={258} h={96} />
    <T x={28} y={98} w={600}>Cần chú ý</T>
    <T x={28} y={120} s={10.5} c={C.warn}>● Acc A · Tuần: còn 25%</T>
    <T x={28} y={140} s={10.5} c={C.dim}>✦ Nên dùng tiếp: Acc B (100%)</T>
    <Box x={286} y={78} w={258} h={96} />
    {[30, 50, 20, 70, 45, 80, 60, 35, 90, 55].map((h, i) => <rect key={i} x={300 + i * 23} y={164 - h} width={14} height={h} rx={3} fill={i % 3 ? C.claude : C.codex} opacity={0.85} />)}
  </Svg>;
}

function IllFlow() {
  const N = (x: number, y: number, t: string, sub: string, st: 'ok' | 'run' | 'wait', c: string) => <g>
    <Box x={x} y={y} w={150} h={40} r={9} s={st === 'ok' ? C.ok : st === 'run' ? '#8b7cff' : C.line} dash={st === 'wait'} />
    {st === 'run' && <Pulse x={x} y={y} w={150} h={40} />}
    <rect x={x + 9} y={y + 9} width={22} height={22} rx={6} fill={c} />
    <T x={x + 38} y={y + 18} s={10.5} w={600}>{t}</T><T x={x + 38} y={y + 32} s={9.5} c={C.dim}>{sub}</T>
    {st === 'ok' && <T x={x + 138} y={y + 25} a="middle" c={C.ok}>✓</T>}
  </g>;
  return <Svg h={260}>
    <Box x={8} y={10} w={190} h={240} r={10} />
    <T x={18} y={30} w={600}>Chat</T>
    <Box x={18} y={42} w={170} h={36} r={8} f="#2a3150" s={C.acc} /><T x={26} y={64} s={10}>Làm video 15s cho túi…</T>
    <T x={18} y={100} s={10} c={C.dim}>● Đang chạy · 1:42</T>
    <Box x={150} y={16} w={22} h={20} r={5} f="#2a3150" s={C.acc} /><T x={161} y={30} a="middle" c={C.acc}>⑂</T><Pulse x={150} y={16} w={22} h={20} />
    <T x={210} y={30} w={600}>Sơ đồ chạy</T>
    {N(300, 40, 'Claude Code', 'Nhận lệnh', 'ok', C.claude)}
    {N(220, 100, 'Kling', 'Tạo ảnh ×3', 'ok', '#7b5cff')}{N(390, 100, 'ElevenLabs', 'Giọng đọc', 'ok', '#444')}
    {N(300, 160, 'Kling', 'Gen video', 'run', '#7b5cff')}
    {N(300, 214, 'Thành phẩm', 'Đang chờ', 'wait', C.line)}
    <line x1={375} y1={80} x2={295} y2={100} stroke={C.ok} strokeWidth={1.5} /><line x1={375} y1={80} x2={465} y2={100} stroke={C.ok} strokeWidth={1.5} />
    <line x1={295} y1={140} x2={375} y2={160} stroke="#8b7cff" strokeWidth={1.5} className="g-flow" /><line x1={465} y1={140} x2={375} y2={160} stroke="#8b7cff" strokeWidth={1.5} className="g-flow" />
    <line x1={375} y1={200} x2={375} y2={214} stroke={C.line} strokeWidth={1.5} strokeDasharray="3 3" />
  </Svg>;
}
function IllWorkflows() {
  const steps = ['Nhận lệnh', 'Kling · Ảnh', 'Kling · Video', 'ElevenLabs', 'Thành phẩm'];
  return <Svg h={200}>
    <Box x={8} y={10} w={130} h={180} r={10} />
    <T x={18} y={30} w={600} s={10.5}>Bảng ý tưởng</T>
    {['Video TikTok', 'Bài SEO + ảnh', 'Ảnh 5 góc'].map((t, i) => <g key={i}><Box x={16} y={42 + i * 32} w={114} h={26} r={6} f={i === 0 ? '#2a3150' : C.panel} s={i === 0 ? C.acc : 'transparent'} /><T x={24} y={59 + i * 32} s={10}>{t}</T></g>)}
    {steps.map((t, i) => <g key={i}><Box x={150 + i * 80} y={40} w={70} h={30} r={7} s={i && i < 4 ? C.acc : C.line} /><T x={185 + i * 80} y={59} a="middle" s={9}>{t}</T>{i < 4 && <T x={224 + i * 80} y={59} c={C.dim} a="middle">→</T>}</g>)}
    <Box x={150} y={84} w={300} h={58} r={8} f={C.bg} />
    <T x={160} y={104} s={10} c={C.dim}>Làm video 15s cho {'{{sản_phẩm}}'}, 3 ảnh +</T>
    <T x={160} y={122} s={10} c={C.dim}>giọng đọc, đăng TikTok…</T>
    <Box x={150} y={150} w={140} h={26} r={6} /><T x={158} y={167} s={10} c={C.dim}>sản_phẩm: Túi Aveline</T>
    <Box x={470} y={150} w={70} h={26} r={6} f="#2a3150" s={C.acc} /><T x={505} y={167} a="middle" s={10.5}>▶ Chạy</T><Pulse x={470} y={150} w={70} h={26} />
  </Svg>;
}
function IllLang() {
  return <Svg h={190}>
    <T x={16} y={30} w={600}>Cài đặt › Giao diện › Ngôn ngữ</T>
    {['Tiếng Việt', 'English', '中文', '한국어', '日本語'].map((t, i) => <g key={i}><Box x={16 + i * 92} y={42} w={86} h={28} r={6} f={i === 1 ? '#2a3150' : C.panel} s={i === 1 ? C.acc : C.line} /><T x={59 + i * 92} y={60} a="middle">{t}</T></g>)}
    <Pulse x={108} y={42} w={86} h={28} />
    <T x={16} y={100} w={600}>Góp ý cho tác giả</T>
    <Box x={16} y={110} w={400} h={40} r={7} f={C.bg} /><T x={26} y={134} c={C.dim} s={10.5}>Mình muốn có thêm…</T>
    <Box x={424} y={110} w={118} h={40} r={7} f="#2a3150" s={C.acc} /><T x={483} y={134} a="middle">Gửi góp ý</T>
    <T x={16} y={176} c={C.dim} s={10.5}>Gửi thẳng tới email tác giả. Mạng/máy chủ lỗi thì app tự lưu và gửi lại sau.</T>
  </Svg>;
}

type Sec = { id: string; title: string; icon: string; what: string; steps: string[]; ill: () => ReactNode; go?: () => void; goLabel?: string };
export const GUIDE: Sec[] = [
  { id: 'start', title: 'Làm quen giao diện', icon: 'home', what: 'NEXORA gom Claude Code, Codex và các nền tảng AI (Kling, Dreamina, ElevenLabs…) vào một chỗ: chat, theo dõi hạn mức/credit, lưu ghi chú và xem thành phẩm.', steps: ['Thanh trên: Trang chủ (icon nhà), Trò chuyện, Claude Code, Codex, AI Monitor, Thành phẩm, Sổ tay, Dự án.', 'Bấm ··· → "Hiện trên thanh trên" để ẩn/hiện từng tab cho gọn.', 'Nút chế độ (Standard / Focus / Developer) đổi bố cục: Focus chỉ còn khung chat.', 'Linh vật Nexo ở góc dưới: bấm vào khi cần gợi ý cho trang đang mở.'], ill: IllTopbar },
  { id: 'accounts', title: 'Tài khoản & đăng nhập', icon: 'user', what: 'Mỗi tài khoản (cá nhân, công ty) có hồ sơ riêng, lịch sử chat riêng; không trộn lẫn.', steps: ['Cài đặt › Tài khoản › Thêm tài khoản.', 'Claude Code / Codex: Terminal mở lệnh đăng nhập chính thức. Kling: cửa sổ đăng nhập riêng cho từng tài khoản.', 'Đăng nhập xong mà app chưa đổi trạng thái: bấm nút ↻ nhỏ cạnh "Đăng nhập".', 'Đổi tài khoản đang dùng: nút tên tài khoản ở góc phải thanh trên.'], ill: IllAccounts, go: () => set({ page: 'settings' }), goLabel: 'Mở Cài đặt' },
  { id: 'notes', title: 'Sổ tay — lưu bài học', icon: 'file', what: 'Lưu những câu trả lời, mẹo, bài học hay từ chat để dùng lại. Mỗi ghi chú là một file markdown trong thư mục của bạn (mở được bằng Obsidian).', steps: ['Trong chat, rê chuột vào câu trả lời → bấm 🔖 Lưu sổ tay. Muốn lưu một đoạn: bôi đen rồi chuột phải.', 'Đặt tiêu đề, gắn tag (vd. hook, seedance, brand) → Lưu.', 'Tab Sổ tay: tìm theo chữ, lọc theo tag, sửa, chép, mở chat nguồn.', 'Tích nhiều ghi chú → "Tạo skill" để Claude Code/Codex tự đọc các bài học này ở phiên sau.'], ill: IllNotes, go: () => set({ page: 'notes' }), goLabel: 'Mở Sổ tay' },
  { id: 'prompts', title: 'Mẫu prompt — khỏi gõ lại', icon: 'list', what: 'Lưu các prompt hay dùng (brief Seedance, khung hook, kịch bản…). Chỗ thay đổi mỗi lần viết là {{tên biến}}.', steps: ['Sổ tay › Mẫu prompt › Mẫu mới, hoặc gõ trong khung chat rồi bấm ☰ › "Lưu đang gõ".', 'Viết {{sản phẩm}}, {{USP}}… ở chỗ cần điền.', 'Khi chat: bấm nút ☰ cạnh khung soạn → chọn mẫu → điền biến → chèn.', 'Mẫu dùng nhiều tự nổi lên đầu; giá trị điền lần trước được nhớ.'], ill: IllPrompts, go: () => { set({ page: 'notes' }); setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-notes-tab', { detail: 'prompts' })), 50); }, goLabel: 'Mở Mẫu prompt' },
  { id: 'media', title: 'Thành phẩm — xem & so sánh', icon: 'image', what: 'Xem nhanh mọi video, ảnh, âm thanh trong thư mục dự án mà không cần mở Finder; so 2 bản render cạnh nhau.', steps: ['Chọn thư mục ở nút thư mục (danh sách lấy từ các thư mục bạn đã chat).', 'Lọc Video / Ảnh / Âm thanh, gõ tên để lọc.', 'Bấm để xem lớn; ← → để chuyển file; chuột phải để mở Finder, chép đường dẫn.', 'Tích ô góc trên của 2 file → khung so sánh, có nút phát cùng lúc.'], ill: IllMedia, go: () => set({ page: 'media' }), goLabel: 'Mở Thành phẩm' },
  { id: 'home', title: 'Trang chủ & theo dõi hạn mức', icon: 'monitor', what: 'Một màn hình xem tình hình: tài khoản nào sắp hết hạn mức, nên dùng tài khoản nào, token đã dùng và giá trị quy đổi theo giá API.', steps: ['"Cần chú ý" báo tài khoản cần đăng nhập hoặc hạn mức dưới 30%.', '"Nên dùng tiếp" gợi ý tài khoản còn nhiều hạn mức nhất — bấm để mở phiên mới bằng tài khoản đó.', 'Token đã dùng đọc từ log trên máy; số $ chỉ để so sánh, không phải tiền bị trừ.', 'Mỗi ô tài khoản có nút ↻ để cập nhật và ··· để đăng nhập, xem lịch sử 7 ngày, đổi tên, đặt mặc định.'], ill: IllHome, go: () => set({ page: 'home' }), goLabel: 'Mở Trang chủ' },
  { id: 'flow', title: 'Sơ đồ chạy — xem AI làm gì', icon: 'branch', what: 'Khi bạn ra lệnh, sơ đồ bên cạnh chat vẽ từng app mà AI đang gọi (Kling, ElevenLabs, trình duyệt, Terminal…). Ô đang làm sáng tím, xong thì xanh, lỗi thì đỏ; cần duyệt thì hiện ô vàng có nút Cho phép / Từ chối.', steps: ['Mở một chat, bấm nút ⑂ (hình nhánh) trên đầu khung chat — cạnh nút khung file.', 'Khi AI gọi một app khác (vd Kling gen video), sơ đồ tự bật ra. Tắt tự bật bằng nút ✦ trên đầu sơ đồ.', 'Bấm vào một ô để xem từng lệnh đã gọi; ô Thành phẩm cuối cùng liệt kê file/ảnh tạo ra — bấm để mở.', 'Nút ‹ › trên đầu sơ đồ để xem lại các lượt trước trong cùng chat.', 'Dưới cùng: tổng thời gian, số bước, credit (khi app có báo), nút Dừng và Lưu thành quy trình.'], ill: IllFlow, go: () => set({ page: 'chat' }), goLabel: 'Mở chat để thử' },
  { id: 'flows', title: 'Bảng ý tưởng — vẽ quy trình, AI chạy theo', icon: 'branch', what: 'Phác quy trình thành các ô nối nhau, mỗi ô ghi app và tiêu chí. AI đọc, góp ý, rồi chạy thật trong chat; giao task mới AI vẫn theo bảng. Dùng cho làm video, giáo viên lên giáo án, sinh viên học bài / học ngôn ngữ.', steps: ['Mở tab Bảng ý tưởng, bấm "Tạo từ mẫu" hoặc + để tạo bảng trống.', 'Kéo chấm tròn bên phải ô sang ô khác để nối; nhấp đúp chỗ trống để thêm bước.', 'Bấm một ô để chọn app và ghi chú bước đó cần gì; không chọn ô thì ghi Mục tiêu chung.', 'Bấm "AI đọc & góp ý" → AI góp ý trong chat → "Áp dụng góp ý".', 'Bấm Chạy, hoặc gõ task mới rồi "Giao task".'], ill: IllWorkflows, go: () => set({ page: 'flows' }), goLabel: 'Mở Bảng ý tưởng' },
  { id: 'lang', title: 'Ngôn ngữ & góp ý', icon: 'gear', what: 'Đổi toàn bộ giao diện sang English, 中文, 한국어 hoặc 日本語; Nexo cũng nói và nghe theo ngôn ngữ đó. Góp ý cho tác giả gửi thẳng qua email.', steps: ['Cài đặt › Giao diện › Ngôn ngữ, hoặc menu ··· › Ngôn ngữ.', 'Nội dung chat của bạn và câu trả lời của AI giữ nguyên, không bị dịch.', 'Góp ý: Cài đặt › Giao diện (cuối trang), menu ··· hoặc menu của Nexo › "Góp ý cho tác giả…".'], ill: IllLang, go: () => set({ page: 'settings' }), goLabel: 'Mở Cài đặt' },
];

const NEW = new Set(['flow', 'flows', 'lang']);
export function GuidePage() {
  const [sel, setSel] = useState<string>(() => (window as any).__guideSec || 'start');
  useEffect(() => { const h = (e: any) => setSel(e.detail); window.addEventListener('nexora-guide', h); return () => window.removeEventListener('nexora-guide', h); }, []);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo(0, 0); }, [sel]);
  const s = GUIDE.find(x => x.id === sel) || GUIDE[0]; const Ill = s.ill; const i = GUIDE.indexOf(s);
  return (
    <div className="page guide-page">
      <div className="guide-nav">
        <div className="guide-title"><Icon n="info" s={15} />Hướng dẫn</div>
        <button className="btn-primary sm guide-tour" onClick={() => startTour(true)}>▶ Nexo dẫn đi từng bước</button>
        {GUIDE.map((g, k) => <button key={g.id} className={g.id === s.id ? 'on' : ''} onClick={() => setSel(g.id)}><span className="num">{k + 1}</span>{g.title}{NEW.has(g.id) && <span className="new-tag">MỚI</span>}</button>)}
        <div className="muted small" style={{ padding: '12px 10px' }}>Phím tắt: ⌘N chat mới · ⌘K tìm · ⌘B ẩn/hiện cột trái · ⌘1/2/3 đổi chế độ</div>
      </div>
      <div className="guide-body" ref={ref}>
        <h2><Icon n={s.icon} s={18} /> {s.title}</h2>
        <p className="guide-what">{s.what}</p>
        <Ill />
        <ol className="guide-steps">{s.steps.map((t, k) => <li key={k}>{t}</li>)}</ol>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          {s.go && <button className="btn-primary" style={{ padding: '0 14px', height: 32 }} onClick={s.go}>{s.goLabel}</button>}
          <span className="spacer" />
          {GUIDE[i - 1] && <button className="ghost" onClick={() => setSel(GUIDE[i - 1].id)}>‹ {GUIDE[i - 1].title}</button>}
          {GUIDE[i + 1] && <button className="ghost" onClick={() => setSel(GUIDE[i + 1].id)}>{GUIDE[i + 1].title} ›</button>}
        </div>
      </div>
    </div>
  );
}
/** Opens the guide at a section (used by "?" buttons and the mascot). */
import { startTour } from '../components/Tour';
export function openGuide(id: string) { (window as any).__guideSec = id; set({ page: 'guide' }); setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-guide', { detail: id })), 30); }
