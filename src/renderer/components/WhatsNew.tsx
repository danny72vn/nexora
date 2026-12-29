// “Có gì mới”: the version pill beside the logo and the gift button in the top bar open this list of releases,
// newest first. A dot shows on the button until the current version has been opened once.
import { useState } from 'react';
import { Modal } from './ui';
import { useStore, setUI } from '../state';

type Rel = { v: string; date: string; title: string; items: string[] };
export const RELEASES: Rel[] = [
  { v: '1.12.0', date: '10/12/2026', title: 'Video AI hay + bảng ý tưởng xịn hơn', items: [
    'Kiến thức có thêm mục 🎬 Video: video YouTube về AI tự cập nhật mỗi ngày từ 155 kênh (Việt, Mỹ, Anh, Nhật, Hàn, Trung, Đài, Đức, Ấn), lọc Video ngang / Shorts, theo ngôn ngữ và chủ đề (💰 Kiếm tiền với AI, ✍️ Prompt & content…).',
    '🔥 Đang hot: thanh các sản phẩm AI vừa ra mắt được nhiều kênh cùng làm video (vd Nano Banana 3), nhãn 🔥 Hot. Nút ＋ Thêm kênh: dán link kênh YouTube bạn thích, video mới của kênh tự vào tab 📌 Kênh của bạn. Bỏ mục Mục tiêu / Dành cho bạn và nút Chia sẻ video cho gọn.',
    '🌐 Dịch sang tiếng Việt: dịch tiêu đề và mô tả video tiếng Anh, bật phụ đề tiếng Việt khi xem.',
    'Bảng ý tưởng: thêm ảnh / tệp / thư mục làm tư liệu (kéo thả từ Finder, ⌘V dán ảnh), gắn tư liệu vào từng bước.',
    'Dây nối: bấm dây để xoá (✕) hoặc kéo đầu mũi tên sang bước khác để nối lại. Chuột phải lên nền / ô / dây / giấy để có menu.',
    'Chế độ toàn màn hình khi vẽ, và khung Hỏi AI bên cạnh: hỏi ý tưởng, AI đề xuất bảng mới, bấm Áp dụng là xong (bỏ nút "AI đọc & góp ý" cũ cho gọn).',
    'Sửa lỗi không cuộn được trang Kiến thức. Sửa nút bị xuống dòng, chữ tràn (vd "Xem video trên Telegram").',
  ] },
  { v: '1.11.0', date: '10/12/2026', title: 'Bảng ý tưởng thành bảng vẽ thật', items: [
    'Phóng to / thu nhỏ: ⌘ + cuộn, chụm 2 ngón, hoặc nút − / + ; nút Vừa màn hình (⌘ 0). Kéo chỗ trống để di chuyển cả bảng.',
    'Kéo góc ô để đổi cỡ, chọn màu cho từng ô.',
    'Giấy ghi chú: dán ý tưởng tự do lên bảng, đổi màu, AI cũng đọc khi góp ý / chạy.',
    'Khung ghi chú phía dưới thu gọn được và kéo đổi chiều cao.',
    'Trang Skills: bỏ mục "Mới tạo 14 ngày" bị trùng, thêm giải thích MCP / Plugins / Skills.',
  ] },
  { v: '1.10.3', date: '10/12/2026', title: 'Phân biệt skill riêng và skill chung', items: [
    'Mỗi skill có nhãn: 🔒 Riêng (chỉ máy này) · 📁 Theo thư mục (tự dò Drive / iCloud / Dropbox / git remote) · 👥 Chung (đồng bộ từ claude.ai, ai đăng nhập tài khoản đó cũng thấy) · 🧩 Plugin.',
    'Lọc nhanh theo loại; nhóm skill riêng luôn nằm trên cùng. Rê chuột vào nhãn để xem vì sao.',
    'Skill tạo trong NEXORA luôn là skill riêng. Ô chọn skill trong Bảng ý tưởng cũng hiện nhãn.',
  ] },
  { v: '1.10.2', date: '10/12/2026', title: 'Skills hiện đủ', items: [
    'Trang Skills giờ đọc thêm skill đồng bộ từ claude.ai (vd hook-master, brand-script-writer-v2) và skill nằm trong thư mục dự án (.claude/skills), trước đây bị thiếu.',
  ] },
  { v: '1.10.1', date: '10/12/2026', title: 'Skill dễ hiểu hơn, gắn skill + prompt vào bảng', items: [
    'Plugins & MCP → Skills: nút "Giải thích tiếng Việt" — Claude viết 1–2 câu tiếng Việt mỗi skill làm được gì (chỉ chạy khi bạn bấm, lưu lại).',
    'Mục "🆕 Mới tạo 14 ngày qua": skill Claude/Codex vừa lưu trong lúc chat, kèm ngày tạo và nút mở lại đúng chat đã tạo ra skill đó.',
    'Nút "Chép /tên-skill" để dán vào chat dùng ngay.',
    'Bảng ý tưởng: mỗi bước chọn được skill và viết prompt riêng; AI chạy bảng sẽ dùng đúng skill / prompt đó.',
  ] },
  { v: '1.10.0', date: '10/12/2026', title: 'Bảng ý tưởng — vẽ quy trình, AI góp ý rồi chạy', items: [
    'Tab "Quy trình" thành "Bảng ý tưởng": vẽ các bước thành ô nối nhau (kiểu n8n), mỗi ô chọn app (Kling, Higgsfield, Dreamina, ElevenLabs, Canva…) và ghi chú bước đó cần gì.',
    '"AI đọc & góp ý": AI đọc cả bảng trong chat, góp ý bước thiếu / mơ hồ và trả bảng đã sửa → bấm "Áp dụng góp ý".',
    '"Chạy" chạy cả bảng thật trong chat (hỏi trước khi gọi app tốn credit). "Giao task" bắt đầu việc mới theo đúng bảng.',
    'Mẫu sẵn: Làm video quảng cáo, Lên giáo án, Học ngôn ngữ, Học bài / ôn thi.',
  ] },
  { v: '1.9.2', date: '09/12/2026', title: 'Kết nối nền tảng qua Chrome, logo đúng hãng', items: [
    'Higgsfield, Runway, Pika, HeyGen, Ideogram, Canva giờ kết nối qua MCP chính thức như Kling: bấm Kết nối → Chrome mở trang xác nhận → bấm Cho phép. Không còn đăng nhập trong cửa sổ NEXORA.',
    'Cần tài khoản khác với Chrome: menu ⋯ → “Kết nối trong cửa sổ riêng của NEXORA”.',
    'Màn xác nhận kết nối (Higgsfield, Canva, Ideogram, Pika) hiện logo NEXORA thay vì chữ N.',
    'Logo đúng hãng cho mọi nền tảng có sẵn; nền tảng bạn tự thêm cũng tự lấy logo từ website của nó.',
  ] },
  { v: '1.9.0', date: '09/12/2026', title: 'Góp ý tới được tác giả, thống kê chia sẻ chạy lại', items: [
    'Góp ý cho tác giả / Liên hệ giờ lưu vào hộp góp ý riêng trên máy chủ NEXORA (chỉ admin đọc). Trước đây dịch vụ gửi email từ chối nên góp ý không tới.',
    'Chia sẻ thống kê sử dụng với admin hết lỗi “permission denied”.',
    'Admin: Cộng đồng → Bảng admin → 💌 Hộp góp ý.',
  ] },
  { v: '1.8.9', date: '09/12/2026', title: 'Quản lý giọng Nexo', items: [
    'Menu Nexo → “Quản lý giọng Nexo”: bật/tắt từng câu Nexo nói (câu tắt thì không bao giờ nói nữa, lời nhắc chữ vẫn hiện), nghe thử từng câu, đổi giọng ngay tại đó.',
    'Chọn mức Nexo tự lên tiếng: Bình thường / Chỉ việc quan trọng (xong việc, cần duyệt, sắp hết hạn mức) / Không tự nói.',
    'Đang gõ phím thì Nexo im 30 giây, không bất ngờ chen vào làm giật mình.',
    'Công tắc mỗi câu cho biết đúng Nexo có nói hay không; câu đang im theo chế độ vẫn gạt bật riêng được. Nút “Đổi giọng…” mở đúng bảng chọn giọng.',
  ] },
  { v: '1.8.7', date: '09/12/2026', title: 'Icon NEXORA không còn mất khỏi Dock', items: [
    'Sửa lỗi icon NEXORA biến mất khỏi thanh Dock (và khỏi ⌘Tab) sau khi thẻ thông báo hay Nexo nổi xuất hiện.',
  ] },
  { v: '1.8.6', date: '08/12/2026', title: 'Nexo ngoài màn hình biết tương tác', items: [
    'Bấm 1 lần: Nexo vẫy tay, hiện bong bóng chào và cho biết AI đang làm gì, việc nào chờ bạn duyệt (bấm vào việc là mở đúng chat).',
    'Bấm đúp vào Nexo mới vào app. Mắt Nexo nhìn theo chuột, rê vào là đỏ má cười.',
    'AI làm xong khi bạn ở ngoài: Nexo hiện bong bóng “Xong rồi nè!” có nút Xem ngay, thay cho thẻ góc màn hình. Vẫn im lặng, không phát tiếng.',
  ] },
  { v: '1.8.5', date: '08/12/2026', title: 'Nexo nổi ngoài màn hình', items: [
    'Ra app khác là Nexo nổi ở góc màn hình; bấm vào nó là quay lại NEXORA ngay. Kéo để dời chỗ, chuột phải để tắt hoặc đưa về góc.',
    'Bấm icon NEXORA trên Dock luôn đưa cửa sổ lên trước, kể cả khi đã thu nhỏ.',
  ] },
  { v: '1.8.4', date: '08/12/2026', title: 'Nexo im lặng khi bạn ở ngoài app', items: [
    'Đang dùng app khác: Nexo không nói, không phát âm thanh gì — chỉ báo khi AI làm xong việc.',
  ] },
  { v: '1.8.3', date: '08/12/2026', title: 'Sửa thẻ thông báo che góc màn hình', items: [
    'Thẻ thông báo góc phải dưới giờ đóng hẳn khi tắt, không còn nằm vô hình chặn chuột (che cả Nexo, bấm vào lại nhảy vào app).',
    'Thẻ góc chỉ hiện khi AI làm xong hoặc cần bạn duyệt; các thông báo khác (lỗi MCP…) chỉ nằm trong chuông.',
  ] },
  { v: '1.8.2', date: '08/12/2026', title: 'Sửa chữ lệch trong ô chat', items: [
    'Tin nhắn dài có link: chữ không còn bị lệch xuống so với con trỏ hay bị che khi cuộn.',
  ] },
  { v: '1.8.1', date: '08/12/2026', title: 'Link xanh & giữ nguyên tin đang soạn', items: [
    'Dán link vào ô chat là hiện màu xanh; link trong tin bạn đã gửi bấm được, mở bằng trình duyệt.',
    'Sang trang khác hay đóng app rồi quay lại: ảnh/file đã đính kèm và skill đã chọn vẫn còn trong ô chat, không chỉ còn chữ.',
  ] },
  { v: '1.8.0', date: '08/12/2026', title: 'Biết rõ AI đang làm gì, xong thật mới báo', items: [
    'AI để việc chạy ngầm (gen video, lệnh dài…) thì không báo “Đã hoàn tất” nữa: hiện dòng “Đang chạy ngầm” có đồng hồ, xong hết mới báo.',
    'Bảng danh sách việc kiểu Claude dưới chat: vòng tròn quay ở bước đang làm, tick xanh bước đã xong, thanh tiến độ.',
    'Nexo chỉ nói “xong rồi” khi bạn không ở app hoặc đang xem chat khác; tab và mục chat vừa xong nhấp nháy xanh tới khi bạn mở.',
    'Đang ở ngoài app: thẻ thông báo hiện ở góc phải dưới màn hình (giống Zalo), bấm vào là mở đúng chat.',
    'Chế độ khách: không muốn đăng nhập Google vẫn dùng app bình thường, chỉ phần Cộng đồng cần đăng nhập.',
    'Giờ làm mới hạn mức ghi theo thứ: “Hôm nay 14:49”, “Thứ Sáu 12/12, 16:00”.',
  ] },
  { v: '1.7.0', date: '08/12/2026', title: 'Bàn giao sang tài khoản khác', items: [
    'Hết token giữa chừng: chuột phải đoạn chat → “Bàn giao sang tài khoản khác”, chọn tài khoản rồi bấm một nút.',
    'NEXORA tự viết HANDOFF.md (mục tiêu, việc tới đâu, file đã làm, danh sách việc, lời cuối của AI) + toàn bộ hội thoại vào thư mục handoff/ của dự án — không tốn token tài khoản cũ.',
    'Skill chat cũ đã dùng được sao chép theo, và cài vào .claude/skills của dự án để tài khoản mới gọi được.',
    'Chat ở thư mục tạm thì tự tạo thư mục dự án riêng và chép file đã làm sang.',
    'Mở chat mới ở tài khoản mới và gửi luôn lời nhờ đọc bàn giao rồi làm tiếp.',
  ] },
  { v: '1.6.0', date: '08/12/2026', title: 'Phiên bản & Có gì mới', items: [
    'Số phiên bản hiện nhỏ cạnh logo, bấm vào xem bảng “Có gì mới”.',
    'Nút 🎁 trên thanh trên: xem bản mới có gì và các bản cũ đã thêm gì.',
    'Lời nhắc sắp hết hạn mức gọn hơn, bỏ nút “Chuyển hội thoại này sang tk khác”.',
  ] },
  { v: '1.5.0', date: '08/12/2026', title: 'Nexo cute & phim giới thiệu 3D', items: [
    'Giọng Nexo cute thu sẵn 53 câu (chào theo buổi, hướng dẫn, nhắc nghỉ, báo xong việc…), chạy offline.',
    'Bảng “Lịch nói & âm thanh”: xem Nexo nói gì, lúc nào, nghe thử từng câu và từng hiệu ứng.',
    'Phim giới thiệu 3D: Nexo chui ra từ con chip, bay qua 6 thế giới tính năng rồi hiện logo.',
    'Kiến thức thành trang riêng trên thanh chính; mục “Trò chuyện” đổi tên thành “Tất cả AI”.',
    'Danh sách thành viên bật/tắt bằng nút; thông báo admin gắn được tới 4 ảnh; SFX to rõ hơn.',
    'Sửa lỗi trang Cộng đồng bị treo khi mở.',
  ] },
  { v: '1.4.0', date: '08/12/2026', title: 'Không gian, giọng nói & bảng thông báo', items: [
    'Xoá là xoá hẳn (file chuyển vào Thùng rác), không tự hiện lại.',
    'Tab Không gian gom Thành phẩm, Quy trình, Sổ tay, Dự án, Plugins; Kho tool trở lại thanh chính.',
    'Hiệu ứng âm thanh dễ thương, mẹo nhỏ định kỳ, gợi ý bài học trên Trang chủ.',
    'Bảng thông báo của admin, thống kê năng suất (tự chọn, chỉ đếm số).',
    'Chuyển hội thoại sang tài khoản khác từ danh sách chat.',
  ] },
  { v: '1.3.0', date: '07/12/2026', title: 'Cộng đồng, tin tức & tài khoản', items: [
    'Đăng nhập Google, Phòng chung, diễn đàn Hỏi đáp/Khoe/Góp ý, bạn bè và tin nhắn riêng.',
    'Tin tức AI dạng tạp chí, đọc ngay trong app, mục 🔥 Hot và ⭐ Nên đọc.',
    'Đăng nhập nền tảng web AI ngay trong app (mỗi tài khoản một cửa sổ riêng).',
    'Nexo có cuộc trò chuyện riêng cho từng tài khoản, nhắc đổi tài khoản khi sắp hết hạn mức.',
    'Phân quyền theo tài khoản (Nexo, hỏi tin tức, dự phòng hạn mức).',
  ] },
  { v: '1.2.0', date: '07/12/2026', title: 'Trang chủ, Nexo & quy trình', items: [
    'Trang chủ gộp AI Monitor: token đã dùng, chi phí quy đổi, thông số máy.',
    'Nexo: lời chào, nhắc nghỉ, nói chuyện bằng giọng, mở lại chat dở khi app tắt đột ngột.',
    'Sổ tay, thư viện prompt, thư viện ảnh/video có so sánh.',
    'Sơ đồ chạy trực tiếp bên cạnh chat và trang Quy trình đã lưu.',
    'Chế độ quyền mới cho Claude/Codex; giao diện 5 ngôn ngữ; hộp góp ý gửi tác giả.',
    'Kho tool GitHub chọn lọc theo chủ đề.',
  ] },
  { v: '1.1.0', date: '07/12/2026', title: 'Chat & tài khoản', items: [
    'Logo mới, gom bước tool kiểu Claude, sidebar phẳng có lọc ngày.',
    'Dán ảnh bằng ⌘V, xếp hàng tin nhắn khi AI đang chạy, khung xem file/PDF.',
    'Theo dõi trực tiếp phiên Claude/Codex đang mở trên máy.',
    'Xem credit Dreamina và Kling; nút kết nối/đăng nhập tài khoản trong Cài đặt.',
  ] },
  { v: '1.0.0', date: '06/12/2026', title: 'Ra mắt NEXORA', items: [
    'AI workspace & monitor cho Claude Code và Codex: nhiều tài khoản, nhiều tab chat, theo dõi hạn mức.',
  ] },
];

let openFn: ((v: boolean) => void) | null = null;
export const openWhatsNew = () => openFn?.(true);
export function WhatsNewHost() { const [o, setO] = useState(false); openFn = setO; return o ? <WhatsNew onClose={() => setO(false)} /> : null; }

/** True while the running version's notes have not been opened yet. */
export function useHasNew() { const ver = useStore(s => s.info?.version); const seen = useStore(s => s.ui.seenVer); return !!ver && seen !== ver; }

function WhatsNew({ onClose }: { onClose: () => void }) {
  const ver = useStore(s => s.info?.version) || RELEASES[0].v; const seen = useStore(s => s.ui.seenVer);
  const [open, setOpen] = useState<string>(ver);
  if (seen !== ver) setTimeout(() => setUI({ seenVer: ver }), 0);
  return <Modal title="Có gì mới trong NEXORA" onClose={onClose} width={620}>
    <div className="wn">
      <div className="wn-cur">Đang dùng <b>v{ver}</b></div>
      {RELEASES.map(r => {
        const cur = r.v === ver; const on = open === r.v;
        return <div key={r.v} className={`wn-rel ${cur ? 'cur' : ''}`}>
          <button className="wn-head" onClick={() => setOpen(on ? '' : r.v)}>
            <span className="wn-v">v{r.v}</span><span className="wn-t">{r.title}</span>
            {cur && <span className="wn-tag">Bản hiện tại</span>}
            <span className="wn-d">{r.date}</span><span className={`wn-chev ${on ? 'on' : ''}`}>›</span>
          </button>
          {on && <ul>{r.items.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        </div>;
      })}
    </div>
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button className="btn-primary" style={{ padding: '0 18px' }} onClick={onClose}>Đã xem</button></div>
  </Modal>;
}
