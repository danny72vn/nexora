#!/usr/bin/env python3
"""nexora-gate — điều khiển NEXORA từ dòng lệnh (cho agent Nexo trên máy này).

  nexora-gate accounts                         tài khoản Claude Code / Codex trong NEXORA
  nexora-gate list [-n 20]                     các cuộc trò chuyện gần đây
  nexora-gate new -a <tên|id> [-C thư_mục] [-t tiêu_đề] [-p "lời nhắn"] [--wait 600]
  nexora-gate send <id> "lời nhắn" [--wait 600]
  nexora-gate show <id> [--last 10]
  nexora-gate stop <id>

-a nhận id hoặc một phần tên tài khoản (vd "Work (Max)"). --wait: chờ tới khi chạy xong (giây) rồi in câu trả lời cuối.
Thẻ phê duyệt (cho phép lệnh/sửa file) vẫn hiện trong app để anh tự bấm — cổng không duyệt thay được.
"""
import argparse, json, os, sys, time, urllib.request, urllib.error

CFG = os.path.expanduser('~/Library/Application Support/NEXORA/gate.json')


def call(method, path, data=None):
    try:
        cfg = json.load(open(CFG))
    except OSError:
        sys.exit('Chưa thấy cổng NEXORA: mở app NEXORA (bản có cổng) trước.')
    req = urllib.request.Request(cfg['url'] + path, method=method,
                                 data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + cfg['key'], 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f'Lỗi {e.code}: {e.read().decode(errors="replace")}')
    except urllib.error.URLError:
        sys.exit('NEXORA chưa mở (không kết nối được cổng 127.0.0.1).')


def pick_account(q):
    accs = call('GET', '/v1/accounts')
    hit = [a for a in accs if a['id'] == q] or [a for a in accs if q.lower() in a['label'].lower()]
    if len(hit) != 1:
        sys.exit(f'Không chọn được 1 tài khoản cho "{q}". Có: ' + '; '.join(f"{a['label']} ({a['id']})" for a in accs))
    return hit[0]


def wait(cid, secs):
    end = time.time() + secs; c = call('GET', f'/v1/convs/{cid}')
    time.sleep(3)
    while time.time() < end:
        c = call('GET', f'/v1/convs/{cid}')
        if c['waitingApproval']:
            print(f'⏸ Đang chờ anh duyệt {c["waitingApproval"]} thao tác trong app NEXORA (chat {cid}).'); return c
        if not c['busy'] and c['state'] not in ('running', 'starting'):
            break
        time.sleep(5)
    else:
        print(f'⏳ Hết {secs}s, chat {cid} vẫn đang chạy.')
    return c


def show(c, last=1):
    print(f"[{c['id']}] {c.get('title') or ''} — {c['state']}{' (đang chạy)' if c['busy'] else ''} — {c.get('cwd')}")
    msgs = [i for i in c['items'] if i['role'] in ('assistant', 'error')][-last:]
    for i in msgs:
        print(f"\n{i['role']}: {i['text']}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    sp.add_parser('accounts')
    l = sp.add_parser('list'); l.add_argument('-n', type=int, default=20)
    n = sp.add_parser('new'); n.add_argument('-a', required=True); n.add_argument('-C'); n.add_argument('-t'); n.add_argument('-p')
    n.add_argument('--mode', choices=['default', 'acceptEdits', 'plan']); n.add_argument('--wait', type=int, default=0)
    s = sp.add_parser('send'); s.add_argument('id'); s.add_argument('text'); s.add_argument('--wait', type=int, default=0)
    sh = sp.add_parser('show'); sh.add_argument('id'); sh.add_argument('--last', type=int, default=5)
    st = sp.add_parser('stop'); st.add_argument('id')
    a = ap.parse_args()

    if a.cmd == 'accounts':
        for x in call('GET', '/v1/accounts'):
            print(f"{x['id']}\t{x['provider']}\t{x['label']}\t{x['auth'] or ''}")
    elif a.cmd == 'list':
        for x in call('GET', f'/v1/convs?limit={a.n}'):
            print(f"{x['id']}\t{x['state']}\t{x['title'] or ''}\t{x['cwd'] or ''}")
    elif a.cmd == 'new':
        acc = pick_account(a.a)
        body = {'accountId': acc['id'], 'cwd': os.path.abspath(a.C) if a.C else None, 'title': a.t, 'prompt': a.p}
        if a.mode: body['permissionMode'] = a.mode
        c = call('POST', '/v1/convs', body)
        print(f"Đã mở chat {c['id']} trên {acc['label']}.")
        if a.p and a.wait: show(wait(c['id'], a.wait))
    elif a.cmd == 'send':
        call('POST', f'/v1/convs/{a.id}/send', {'text': a.text}); print('Đã gửi.')
        if a.wait: show(wait(a.id, a.wait))
    elif a.cmd == 'show':
        show(call('GET', f'/v1/convs/{a.id}?last={a.last * 4}'), a.last)
    elif a.cmd == 'stop':
        call('POST', f'/v1/convs/{a.id}/stop', {}); print('Đã dừng.')


if __name__ == '__main__':
    main()
