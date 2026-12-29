import { useStore } from './state';

const vi = {
  chat: 'Trò chuyện', claude: 'Claude Code', codex: 'Codex', monitor: 'AI Monitor', projects: 'Dự án', more: 'Thêm', home: 'Trang chủ', code: 'Code', plugins: 'Plugins', settings: 'Cài đặt',
  newChat: 'Tạo mới', search: 'Tìm kiếm…', accounts: 'Tài khoản', pinned: 'Đã ghim', saved: 'Đã lưu', today: 'Hôm nay', yesterday: 'Hôm qua', thisWeek: 'Tuần này', earlier: 'Trước đó', archived: 'Lưu trữ',
  usage: 'Mức sử dụng', fiveHour: '5 giờ', week: 'Tuần', reset: 'Reset', sessionInfo: 'Thông tin phiên', account: 'Tài khoản', model: 'Model', workspace: 'Workspace', status: 'Trạng thái',
  pluginsMcp: 'Plugins & MCP', skills: 'Skills', monitorSummary: 'AI Monitor (tóm tắt)', viewDetail: 'Xem chi tiết',
  placeholder: 'Nhập yêu cầu cho {p}…', send: 'Gửi', stop: 'Dừng', attach: 'Đính kèm', running: 'Đang chạy', idle: 'Sẵn sàng', waiting: 'Chờ phê duyệt', error: 'Lỗi', stopped: 'Đã dừng', interrupted: 'Có thể resume', starting: 'Đang khởi động',
  remaining: 'còn lại', used: 'đã dùng', noData: 'Chưa có dữ liệu', stale: 'Dữ liệu đã cũ', needAuth: 'Cần xác thực', unsupported: 'Không hỗ trợ tự động', manual: 'Nhập thủ công', refresh: 'Làm mới',
  allow: 'Cho phép', allowSession: 'Luôn cho phép trong phiên', deny: 'Từ chối', standard: 'Standard', focus: 'Focus', developer: 'Developer',
  rename: 'Đổi tên', pin: 'Ghim', unpin: 'Bỏ ghim', archive: 'Lưu trữ', unarchive: 'Bỏ lưu trữ', delete: 'Xoá', save: 'Lưu', unsave: 'Bỏ lưu', resumeTerminal: 'Mở bằng CLI gốc (Terminal)', moveProject: 'Gắn dự án',
  notifications: 'Thông báo', markAllRead: 'Đánh dấu đã đọc', empty: 'Trống', loading: 'Đang tải…',
};
const en: typeof vi = {
  chat: 'Chat', claude: 'Claude Code', codex: 'Codex', monitor: 'AI Monitor', projects: 'Projects', more: 'More', home: 'Home', code: 'Code', plugins: 'Plugins', settings: 'Settings',
  newChat: 'New', search: 'Search…', accounts: 'Accounts', pinned: 'Pinned', saved: 'Saved', today: 'Today', yesterday: 'Yesterday', thisWeek: 'This week', earlier: 'Earlier', archived: 'Archived',
  usage: 'Usage', fiveHour: '5 hours', week: 'Week', reset: 'Resets', sessionInfo: 'Session info', account: 'Account', model: 'Model', workspace: 'Workspace', status: 'Status',
  pluginsMcp: 'Plugins & MCP', skills: 'Skills', monitorSummary: 'AI Monitor (summary)', viewDetail: 'Details',
  placeholder: 'Ask {p}…', send: 'Send', stop: 'Stop', attach: 'Attach', running: 'Running', idle: 'Ready', waiting: 'Needs approval', error: 'Error', stopped: 'Stopped', interrupted: 'Resumable', starting: 'Starting',
  remaining: 'left', used: 'used', noData: 'No data yet', stale: 'Data is stale', needAuth: 'Needs sign-in', unsupported: 'No automatic source', manual: 'Manual entry', refresh: 'Refresh',
  allow: 'Allow', allowSession: 'Always allow this session', deny: 'Deny', standard: 'Standard', focus: 'Focus', developer: 'Developer',
  rename: 'Rename', pin: 'Pin', unpin: 'Unpin', archive: 'Archive', unarchive: 'Unarchive', delete: 'Delete', save: 'Save', unsave: 'Unsave', resumeTerminal: 'Open in native CLI (Terminal)', moveProject: 'Set project',
  notifications: 'Notifications', markAllRead: 'Mark all read', empty: 'Empty', loading: 'Loading…',
};
export type TKey = keyof typeof vi;
export function useT() {
  // Always Vietnamese: the DOM layer (i18nDom.ts) translates the rendered UI into the chosen language.
  useStore(s => s.ui.lang); const d = vi; void en;
  return (k: TKey, vars?: Record<string, string>) => { let s = d[k] || k; if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, b); return s; };
}
