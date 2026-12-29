// “Quản lý giọng Nexo” (was “Lịch nói & âm thanh”): pick the voice, how chatty Nexo is, switch single lines off; one table of every moment Nexo speaks (with the exact recorded line and when it next can
// happen) and every sound effect — each with a ▶ to hear it — plus the switches that control them.
import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { useStore, setUI } from '../state';
import { previewClip, stopSpeak, hasClip, lineGroup, heldByLevel, openVoicePicker } from './Voice';
import { sfx, type Sfx } from './Sfx';
import { nexoClock } from './Nexo';

const LINE: Record<string, string> = {
  greet_morning: 'Chào buổi sáng nè! Nexo đây. Hôm nay mình làm gì đây ta?', greet_noon: 'Chào buổi trưa nè! Ăn cơm chưa đó?', greet_afternoon: 'Chào buổi chiều nè! Cố lên, thêm chút xíu nữa thôi!', greet_evening: 'Chào buổi tối nè! Làm vừa sức thôi nha.', greet_late: 'Ơ, khuya lắm rồi đó nha. Làm nốt rồi đi ngủ sớm nghen.',
  welcome_guide: 'Mở app rồi nè! Muốn giao việc cho AI thì bấm Tạo mới…', welcome_back: 'A, quay lại rồi! Việc hôm trước còn dở đó…',
  first_hello: 'Xin chào! Mình là Nexo… Để Nexo dẫn bạn đi một vòng nha!', tour_done: 'Xong rồi đó! Giờ bạn rành hết rồi nha.',
  done: 'Xong rồi nè! Vào xem kết quả đi! / Ting ting! AI làm xong việc rồi đó nha.', approval: 'Ơ, có việc đang chờ duyệt nè…', lowquota: 'Ui, tài khoản này sắp hết hạn mức rồi…', msg: 'Có tin nhắn mới nè!',
  break: 'Nghỉ tay uống miếng nước, vươn vai… / Chớp mắt vài cái, nhìn ra xa…', lunch: 'Trưa rồi đó! Ăn cơm chưa? Nexo trông máy cho…', dinner: 'Tối rồi, ăn tối chưa đó?', late: 'Khuya rồi á. Làm nốt rồi ngủ sớm cho khỏe nha.',
  resume: 'Lần trước đang làm dở một việc nè…', today: 'Hôm nay làm nhiều ghê á! Có đoạn nào hay thì lưu vào Sổ tay nha.', ask: 'Hôm nay đang làm gì đó? Kể Nexo nghe với!', lesson: 'Có bài này hay lắm nè, đọc thử đi!',
  poke: 'Hì hì, bấm Nexo chi đó? / Ui! Nhột quá à! / Nexo đây! Cần gì nè?', think: 'Để Nexo nghĩ chút nha.', reply: 'Nexo trả lời rồi nè, đọc thử nha!', err: 'Ơ, có lỗi rồi. Thử lại giúp Nexo nha.', resumecrash: 'Ui, lúc nãy app bị tắt đột ngột…',
  tip0: 'Mẹo nhỏ nè… (11 mẹo, lần lượt)', tour0: '11 câu giới thiệu từng mục (Trang chủ → Thêm)',
};
const hm = (t: number) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const inWin = (a: number, b: number) => { const h = new Date().getHours() + new Date().getMinutes() / 60; return a < b ? h >= a && h < b : h >= a || h < b; };
const SFX_INFO: [Sfx, string][] = [['pop', 'Mở bảng Nexo, chuyển bước hướng dẫn'], ['boing', 'Nexo nảy lên khi bấm vào'], ['sparkle', 'Nexo hiện lời nhắc, bắt đầu hướng dẫn'], ['ting', 'Mẹo mới, tin nhắn mới'], ['heart', 'AI làm xong, Nexo trả lời, kết thúc hướng dẫn'], ['whoosh', 'Đóng bảng Nexo, chuyển cảnh intro'], ['squeak', 'Kéo thả Nexo'], ['blip', 'Bấm nút nhỏ']];

let openFn: ((v: boolean) => void) | null = null;
export const openSchedule = () => openFn?.(true);
(window as any).__openSchedule = openSchedule; // test hook
export function ScheduleHost() { const [o, setO] = useState(false); openFn = setO; return o ? <Schedule onClose={() => { stopSpeak(); setO(false); }} /> : null; }

function Schedule({ onClose }: { onClose: () => void }) {
  const ui = useStore(s => s.ui); const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 15e3); return () => clearInterval(t); }, []);
  const tipMin = ui.tipMin ?? 12; const brk = ui.nexoBreakMin ?? 50; const h = new Date().getHours();
  const greetKey = h < 5 ? 'greet_late' : h < 11 ? 'greet_morning' : h < 14 ? 'greet_noon' : h < 18 ? 'greet_afternoon' : h < 23 ? 'greet_evening' : 'greet_late';
  const rows: { when: string; next: string; key: string; sfx: string; now?: boolean }[] = [
    { when: 'Mỗi lần mở app', next: ui.greetOff ? 'Đang tắt' : 'Lời chào theo giờ + 1 câu hướng dẫn', key: greetKey, sfx: '—' },
    { when: '', next: 'Câu hướng dẫn khi mở app', key: 'welcome_guide', sfx: '—' },
    { when: '', next: 'Khi có việc làm dở hôm trước', key: 'welcome_back', sfx: '—' },
    { when: 'Lần đầu dùng / bấm “Hướng dẫn từng bước”', next: 'Intro + 11 bước, mỗi bước một câu', key: 'first_hello', sfx: 'sparkle, whoosh, pop' },
    { when: '', next: 'Giới thiệu từng mục', key: 'tour0', sfx: 'pop' },
    { when: '', next: 'Bước cuối', key: 'tour_done', sfx: 'heart + tim bay' },
    { when: `Mẹo — mỗi ${tipMin} phút`, next: tipMin ? `Lần tới khoảng ${hm(nexoClock.lastChat + tipMin * 60e3)}` : 'Đang tắt', key: 'tip0', sfx: 'ting' },
    { when: `Nghỉ giải lao — làm liền ${brk} phút`, next: brk ? `Sớm nhất ${hm(nexoClock.lastBreak + brk * 60e3)} (nếu vẫn đang làm)` : 'Đang tắt', key: 'break', sfx: 'sparkle' },
    { when: 'Buổi sáng 7:00–10:00', next: 'Khi tới lượt nhắc', key: 'greet_morning', sfx: 'sparkle', now: inWin(7, 10) },
    { when: 'Giờ trưa 11:00–13:30', next: 'Khi tới lượt nhắc', key: 'lunch', sfx: 'sparkle', now: inWin(11, 13.5) },
    { when: 'Giờ tối 18:00–20:00', next: 'Khi tới lượt nhắc', key: 'dinner', sfx: 'sparkle', now: inWin(18, 20) },
    { when: 'Khuya 23:00–4:00', next: 'Khi tới lượt nhắc', key: 'late', sfx: 'sparkle', now: inWin(23, 4) },
    { when: 'AI làm xong một việc', next: 'Ngay lúc xong (cách nhau ≥30 giây)', key: 'done', sfx: 'heart' },
    { when: 'Có việc chờ bạn duyệt', next: 'Ngay lập tức', key: 'approval', sfx: 'sparkle' },
    { when: 'Tài khoản còn dưới 20%', next: 'Ngay lập tức', key: 'lowquota', sfx: 'sparkle' },
    { when: 'Tin nhắn / lời mời kết bạn', next: 'Ngay lập tức', key: 'msg', sfx: 'ting' },
    { when: 'Bấm vào Nexo', next: 'Khoảng 1/3 số lần bấm', key: 'poke', sfx: 'pop + boing + tim bay' },
    { when: 'Hỏi Nexo', next: 'Lúc gửi câu hỏi', key: 'think', sfx: '—' },
    { when: '', next: 'Lúc Nexo trả lời xong', key: 'reply', sfx: 'heart' },
    { when: '', next: 'Khi bị lỗi', key: 'err', sfx: '—' },
    { when: 'Vào Kiến thức / Cộng đồng', next: '1 lần mỗi ngày, gợi ý 1 bài', key: 'lesson', sfx: 'sparkle' },
    { when: 'Còn việc làm dở (2 giờ – 4 ngày)', next: 'Khi tới lượt nhắc', key: 'resume', sfx: 'sparkle' },
    { when: 'Hôm nay ≥ 4 cuộc trò chuyện', next: 'Khi tới lượt nhắc', key: 'today', sfx: 'sparkle' },
    { when: 'Hỏi thăm', next: 'Mỗi 3 giờ, khi tới lượt nhắc', key: 'ask', sfx: 'sparkle' },
    { when: 'App bị tắt đột ngột', next: 'Lần mở lại sau đó', key: 'resumecrash', sfx: 'sparkle' },
  ];
  const off = new Set(ui.lineOff || []);
  const force = new Set(ui.lineOn || []);
  // the switch shows whether Nexo will really say the line: off by hand, or held by the talk level unless forced on
  const speaks = (k: string) => { const g = lineGroup(k); return !off.has(g) && (force.has(g) || !heldByLevel(k)); };
  const toggle = (k: string, on: boolean) => {
    const g = lineGroup(k); const o = new Set(off), f = new Set(force);
    if (on) { o.delete(g); if (heldByLevel(k)) f.add(g); } else { o.add(g); f.delete(g); }
    setUI({ lineOff: [...o], lineOn: [...f] });
  };
  const talk = ui.nexoTalk || 'all';
  const voiceName = !ui.voiceEngine || ui.voiceEngine === 'cute' ? 'Nexo cute (thu sẵn)' : ui.voiceEngine === 'eleven' ? `ElevenLabs · ${ui.elevenVoice?.name || 'chưa chọn'}` : `Giọng máy Mac${ui.macVoice ? ` · ${ui.macVoice}` : ''}`;
  return <Modal title="Quản lý giọng Nexo" onClose={onClose} width={820}>
    <div className="sch-mode">
      <div className="sch-voice"><span className="muted small">Giọng đang dùng</span><b>{voiceName}</b><button className="btn-primary" style={{ marginLeft: 'auto', padding: '0 14px' }} onClick={() => { onClose(); setTimeout(openVoicePicker, 60); }}>Đổi giọng…</button></div>
      <div className="sch-seg">
        <span className="muted small">Nexo tự lên tiếng</span>
        {([['all', 'Bình thường', 'Chào, mẹo, nhắc nghỉ… (im 30 giây sau khi bạn gõ phím)'], ['important', 'Chỉ việc quan trọng', 'Chỉ báo AI xong, cần duyệt, sắp hết hạn mức'], ['never', 'Không tự nói', 'Chỉ nói khi bạn bấm vào hoặc hỏi Nexo']] as const).map(([v, l, d]) =>
          <button key={v} className={`sch-opt ${talk === v ? 'on' : ''}`} onClick={() => setUI({ nexoTalk: v })}><b>{l}</b><small>{d}</small></button>)}
      </div>
    </div>
    <div className="sch-ctl">
      <label><input type="checkbox" checked={!ui.nexoMute} onChange={e => setUI({ nexoMute: !e.target.checked })} />Giọng Nexo</label>
      <label><input type="checkbox" checked={!ui.greetOff} onChange={e => setUI({ greetOff: !e.target.checked })} />Chào khi mở app</label>
      <label><input type="checkbox" checked={!ui.sfxOff} onChange={e => setUI({ sfxOff: !e.target.checked })} />Âm thanh hiệu ứng</label>
      <label>Mẹo mỗi <select className="input" value={tipMin} onChange={e => setUI({ tipMin: +e.target.value })}>{[0, 6, 12, 20, 30, 60].map(m => <option key={m} value={m}>{m ? `${m} phút` : 'tắt'}</option>)}</select></label>
      <label>Nhắc nghỉ sau <select className="input" value={brk} onChange={e => setUI({ nexoBreakMin: +e.target.value })}>{[0, 30, 45, 50, 60, 90].map(m => <option key={m} value={m}>{m ? `${m} phút` : 'tắt'}</option>)}</select></label>
    </div>
    <div className="muted small" style={{ margin: '4px 0 10px' }}>Bây giờ {hm(Date.now())}. Gạt công tắc ở cột “Nói” để bật/tắt từng câu — công tắc tắt (xám) là Nexo im câu đó, kể cả câu đang im theo chế độ ở trên bạn vẫn gạt bật riêng được; lời nhắc chữ vẫn hiện; ▶ để nghe thử. Nexo cute nói các câu thu sẵn (offline, không tốn phí). “Khi tới lượt nhắc” = Nexo chọn 1 lời nhắc hợp nhất mỗi {tipMin || 12} phút; việc gấp (duyệt, hết hạn mức) nói ngay.</div>
    <div className="sch-t">
      <div className="sch-r sch-hd"><span title="Bỏ tick để Nexo không bao giờ nói câu này">Nói</span><span>Khi nào</span><span>Lúc nào / lần tới</span><span>Nexo nói</span><span>SFX</span></div>
      {rows.map((r, i) => { const on = speaks(r.key); const g = lineGroup(r.key); const note = off.has(g) ? 'Bạn đã tắt' : force.has(g) && heldByLevel(r.key) ? 'Luôn nói' : !on ? 'Im theo chế độ' : '';
        return <div key={i} className={`sch-r ${r.now ? 'now' : ''} ${on ? '' : 'off'}`}>
        <span><label className="sw" title={on ? 'Nexo sẽ nói câu này — bấm để tắt' : 'Nexo đang im câu này — bấm để bật'}><input type="checkbox" checked={on} onChange={e => toggle(r.key, e.target.checked)} /><i /></label>{note && <em className="sch-hold">{note}</em>}</span>
        <span>{r.when}{r.now && <em className="sch-now">đang trong khung giờ</em>}</span><span className="muted">{r.next}</span>
        <span className="sch-line">{hasClip(r.key.replace('tip0', 'tip0')) ? <button className="vp-play" title="Nghe thử" onClick={() => previewClip(r.key)}>▶</button> : <i />}<span>{LINE[r.key] || ''}</span></span>
        <span className="muted small">{r.sfx}</span>
      </div>; })}
    </div>
    <div className="vp-h" style={{ marginTop: 14 }}>Âm thanh hiệu ứng</div>
    <div className="sch-sfx">{SFX_INFO.map(([k, d]) => <button key={k} className="sch-s" onClick={() => sfx(k)}><b>▶ {k}</b><small>{d}</small></button>)}</div>
  </Modal>;
}
