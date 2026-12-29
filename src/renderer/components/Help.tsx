// Small "?" next to each area: a popover that says what the area is for, how to use it in a few steps, and one
// real-life example — so a first-time user gets it without reading the full guide.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { openGuide } from '../pages/Guide';

type H = { title: string; what: string; steps: string[]; ex: string; guide?: string };
export const HELP: Record<string, H> = {
  home: { title: 'Trang chủ', guide: 'home',
    what: 'Nhìn một lần biết ngay: tài khoản nào còn hạn mức, phiên nào đang chạy, hôm nay đã làm bao nhiêu việc.',
    steps: ['Xem ô "Cần chú ý" để biết tài khoản sắp hết hạn mức hoặc cần đăng nhập lại.', 'Bấm ô "Phiên đang chạy" để nhảy tới chat đang làm hoặc đang chờ bạn duyệt.', 'Bấm "Cập nhật số liệu" nếu muốn lấy hạn mức mới nhất ngay.'],
    ex: 'Sáng mở app thấy "Acc A · Tuần: còn 12%" màu cam → hôm nay chuyển sang tài khoản Acc B còn 90% để khỏi bị dừng giữa chừng.' },
  chat: { title: 'Khung chat', guide: 'start',
    what: 'Nơi bạn ra lệnh cho Claude Code hoặc Codex làm việc thật trên máy: viết file, chạy lệnh, gọi Kling/ElevenLabs…',
    steps: ['Gõ yêu cầu rồi Enter. Đang chạy vẫn gõ tiếp được — câu mới được gửi luôn cho AI đọc giữa chừng.', 'Kéo thả hoặc dán ảnh/file vào khung để AI xem.', 'Nút ⑂ trên đầu chat mở Sơ đồ chạy; nút ◫ mở khung xem file AI vừa viết.', 'Dừng: bấm Dừng hoặc phím Esc.'],
    ex: 'Dán ảnh túi xách + gõ "viết 3 hook TikTok cho túi này, lưu vào hooks.md" → AI viết file, khung file tự mở để bạn đọc luôn.' },
  composer: { title: 'Ô nhập lệnh', guide: 'prompts',
    what: 'Ngoài gõ chữ: đính kèm file, chèn mẫu prompt có sẵn, nói bằng mic, chọn model và chế độ quyền.',
    steps: ['📎 đính kèm file · ☰ chèn mẫu prompt đã lưu · 🎤 nói thay vì gõ.', 'Chọn model/độ suy nghĩ ở nút cạnh mic (Opus mạnh, Sonnet nhanh).', 'Chế độ "Hỏi trước khi làm" an toàn nhất: AI xin phép trước khi sửa file/chạy lệnh.', '↑ để gọi lại câu vừa gửi; Esc để dừng.'],
    ex: 'Ngày nào cũng viết brief Seedance → lưu thành mẫu prompt có {{sản phẩm}}, lần sau bấm ☰ chọn mẫu, điền tên sản phẩm là xong.' },
  flow: { title: 'Sơ đồ chạy', guide: 'flow',
    what: 'Vẽ trực tiếp AI đang gọi những app nào (Kling, ElevenLabs, trình duyệt, Terminal…), bước nào đang chạy, tốn bao lâu, ra file gì.',
    steps: ['Bấm nút ⑂ trên đầu chat để mở. Khi AI gọi app khác, sơ đồ tự bật ra.', 'Ô tím sáng = đang chạy · xanh = xong · đỏ = lỗi · vàng = chờ bạn duyệt (bấm Cho phép ngay trên sơ đồ).', 'Bấm vào một ô để xem từng lệnh; ô Thành phẩm cuối liệt kê file/ảnh — bấm để mở.', '‹ › để xem lại các lượt trước. Lượt nào ngon → "Lưu thành quy trình".'],
    ex: 'Bảo AI "làm video 15s cho túi Aveline: 3 ảnh Kling + giọng ElevenLabs" → thấy ô Kling sáng lên khi đang gen, xong chuyển xanh, ô Thành phẩm hiện ảnh để bấm xem.' },
  flows: { title: 'Bảng ý tưởng', guide: 'flows',
    what: 'Vẽ quy trình làm việc thành các ô nối nhau (kiểu n8n): mỗi ô là một bước, chọn app dùng và ghi chú bước đó cần gì. AI đọc bảng, góp ý, rồi chạy thật trong chat — lần sau giao task mới AI vẫn làm theo bảng.',
    steps: ['Bấm "Tạo từ mẫu" (làm video, giáo án, học ngôn ngữ, ôn thi) hoặc + cho bảng trống.', 'Kéo ô để di chuyển, kéo chấm tròn bên phải ô sang ô khác để nối, nhấp đúp chỗ trống để thêm bước.', 'Bấm một ô → phía dưới chọn app và ghi chú (kịch bản cần gì, hook ra sao, từ ngữ…). Không chọn ô thì ghi Mục tiêu chung.', '"AI đọc & góp ý" mở chat cho AI đọc bảng (không chạy gì), xong bấm "Áp dụng góp ý" để lấy bảng AI đã sửa.', '"Chạy" chạy cả bảng trong chat; "Giao task" bắt đầu việc mới theo đúng bảng.'],
    ex: 'Bảng "Làm video quảng cáo": Kịch bản → Hook → Ảnh nhân vật + Background → Video → Motion CTA. Hôm sau gõ task "Video cho balo Siena" → Giao task, AI làm theo đúng các bước và ghi chú.' },
  monitor: { title: 'AI Monitor', guide: 'home',
    what: 'Theo dõi hạn mức (Claude/Codex) và credit (Kling…) của từng tài khoản, lấy từ nguồn chính thức — không tự bịa số.',
    steps: ['Mỗi thẻ là một tài khoản: còn bao nhiêu %, khi nào làm mới.', 'Màu cam/đỏ = sắp hết, nên đổi tài khoản.', 'Bấm ↻ để cập nhật ngay; nền tảng chưa có số tự động thì nhập tay.'],
    ex: 'Đang gen video Kling thấy credit còn 300 → biết chỉ đủ khoảng 7 video 10s, chia việc cho tài khoản Kling công ty.' },
  media: { title: 'Thành phẩm', guide: 'media',
    what: 'Xem nhanh mọi video, ảnh, âm thanh trong thư mục làm việc mà không cần mở Finder; so sánh 2 bản cạnh nhau.',
    steps: ['Chọn thư mục ở nút thư mục trên cùng.', 'Lọc Video / Ảnh / Âm thanh, gõ tên để tìm.', 'Rê chuột để xem thử, bấm để xem lớn (← → chuyển file), tích 2 file để so sánh.'],
    ex: 'Render 2 bản hook v1 và v2 → tích cả hai, xem song song để chọn bản giữ chân người xem tốt hơn.' },
  notes: { title: 'Sổ tay', guide: 'notes',
    what: 'Lưu câu trả lời hay, mẹo, bài học từ chat thành ghi chú markdown để dùng lại; kèm Mẫu prompt để khỏi gõ lại.',
    steps: ['Trong chat rê chuột vào câu trả lời → 🔖 Lưu sổ tay.', 'Gắn tag để lọc; mở được bằng Obsidian vì là file .md thật.', 'Tab Mẫu prompt: lưu prompt hay dùng, chỗ thay đổi viết {{biến}}.'],
    ex: 'AI giải thích công thức hook 3 giây rất hay → bấm 🔖, gắn tag "hook". Tuần sau gõ "hook" ở ô tìm là ra ngay.' },
  projects: { title: 'Dự án', guide: 'media',
    what: 'Gom các chat theo thư mục làm việc (mỗi dự án/khách hàng một thư mục) và xem file AI đã tạo trong đó.',
    steps: ['Tạo dự án = chọn một thư mục.', 'Chat mới trong dự án sẽ làm việc trong thư mục đó.', 'Xem danh sách file/artifact AI đã tạo theo dự án.'],
    ex: 'Dự án "Brand – Siena" trỏ tới thư mục Siena: mọi kịch bản, prompt, video của túi Siena nằm chung một chỗ.' },
  extensions: { title: 'Plugins, MCP & Skills', guide: 'start',
    what: 'Xem và quản lý các công cụ gắn thêm cho AI: MCP (Kling, ElevenLabs…), plugin và skill của từng tài khoản.',
    steps: ['Chọn tài khoản để xem nó đang có MCP/skill nào.', 'Thêm MCP bằng lệnh chính thức của CLI — không sửa tay file cấu hình.', 'Skill = quy trình hướng dẫn AI làm một việc theo cách của bạn.'],
    ex: 'Muốn AI tự gen video Kling → kiểm tra tài khoản đang chat đã có MCP "kling" chưa; chưa có thì thêm ở đây.' },
  settings: { title: 'Cài đặt', guide: 'accounts',
    what: 'Thêm/quản lý tài khoản, đổi giao diện & ngôn ngữ, thông báo, sao lưu dữ liệu, và gửi góp ý cho tác giả.',
    steps: ['Tài khoản: thêm tài khoản Claude/Codex/Kling riêng cho cá nhân và công ty.', 'Giao diện: sáng/tối, ngôn ngữ (5 thứ tiếng), Nexo, nhắc nghỉ.', 'Dữ liệu & Backup: sao lưu/khôi phục, mọi thứ nằm trên máy bạn.'],
    ex: 'Có 2 tài khoản Claude (cá nhân + công ty) → thêm cả hai, mỗi cái hồ sơ riêng, lịch sử không lẫn vào nhau.' },
};

export function HelpBtn({ id, s = 14 }: { id: keyof typeof HELP | string; s?: number }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null); const pop = useRef<HTMLDivElement>(null);
  const h = HELP[id];
  useEffect(() => {
    if (!pos) return;
    const off = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setPos(null); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null);
    window.addEventListener('mousedown', off); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', esc); };
  }, [pos]);
  if (!h) return null;
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pos) return setPos(null);
    const r = btn.current!.getBoundingClientRect(); const W = 380;
    setPos({ x: Math.max(8, Math.min(window.innerWidth - W - 8, r.left - 20)), y: r.bottom + 8 });
  };
  return <>
    <button ref={btn} className={`help-q ${pos ? 'on' : ''}`} title="Hướng dẫn khu vực này" onClick={toggle}><span style={{ fontSize: s * 0.78 }}>?</span></button>
    {pos && createPortal(<div ref={pop} className="help-pop" style={{ left: pos.x, top: Math.min(pos.y, window.innerHeight - 120) }} onClick={e => e.stopPropagation()}>
      <div className="hp-h"><Icon n="info" s={15} /><b>{h.title}</b><span className="spacer" /><button className="iconbtn sm" onClick={() => setPos(null)}><Icon n="x" s={13} /></button></div>
      <div className="hp-sec"><span className="hp-l">Dùng để làm gì</span><p>{h.what}</p></div>
      <div className="hp-sec"><span className="hp-l">Cách dùng</span><ol>{h.steps.map((t, i) => <li key={i}>{t}</li>)}</ol></div>
      <div className="hp-ex"><span className="hp-l">Ví dụ thực tế</span><p>{h.ex}</p></div>
      {h.guide && <button className="linkbtn hp-more" onClick={() => { setPos(null); openGuide(h.guide!); }}>Xem hướng dẫn đầy đủ có hình →</button>}
    </div>, document.body)}
  </>;
}
