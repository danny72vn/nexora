(async () => {
  const inv = window.nexora.invoke; const sleep = ms => new Promise(r => setTimeout(r, ms)); const log = [];
  const accs = await inv('accounts.list');
  async function run(provider, model, effort, prompt) {
    const a = accs.find(x => x.provider === provider && x.is_system);
    const c = await inv('convs.create', { provider, accountId: a.id, cwd: '/private/tmp/nexora-e2e', model, effort });
    const t0 = Date.now(); await inv('convs.send', c.id, prompt, [], {});
    let approvals = 0, state;
    for (let i = 0; i < 180; i++) {
      await sleep(1000);
      for (const ap of await inv('approvals.pending')) if (ap.convId === c.id) { approvals++; await inv('approvals.decide', { id: ap.id, decision: 'allow' }); }
      state = (await inv('convs.get', c.id)).state;
      if (i > 3 && ['idle', 'error', 'stopped'].includes(state)) break;
    }
    const r = await inv('convs.open', c.id);
    return { provider, id: c.id, state, approvals, secs: Math.round((Date.now() - t0) / 1000), session: r.conv.session_id, title: r.conv.title, items: r.items.map(i => i.role + ':' + i.kind + ':' + (i.tool ? i.tool.name + '/' + i.tool.status : (i.text || '').slice(0, 80))) };
  }
  try {
  log.push(await run('claude', 'haiku', 'low', 'Dùng công cụ Write tạo file claude.txt với nội dung "xin chao tu claude", rồi trả lời đúng một chữ: XONG'));
  log.push(await run('codex', null, 'low', 'Tạo file codex.txt với nội dung "xin chao tu codex" trong thư mục hiện tại, rồi trả lời đúng một chữ: XONG'));
  log.push({ searchHits: (await inv('convs.search', 'xin chao', {})).length, artifacts: (await inv('artifacts.list', {})).map(a => a.name) });
  await inv('convs.send', log[0].id, 'Nội dung file claude.txt là gì? Trả lời ngắn.', [], {});
  for (let i = 0; i < 90; i++) { await sleep(1000); for (const ap of await inv('approvals.pending')) await inv('approvals.decide', { id: ap.id, decision: 'allow' }); const c = await inv('convs.get', log[0].id); if (i > 3 && c.state === 'idle') { log.push({ resumeSession: c.session_id, same: c.session_id === log[0].session }); break; } }
  } catch (e) { log.push({ error: String(e) }); }
  await inv('settings.set', 'e2e', log);
  return true;
})()
