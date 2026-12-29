(async () => {
  const inv = window.nexora.invoke; const sleep = ms => new Promise(r => setTimeout(r, ms)); const log = {};
  try {
    const all = await inv('convs.list', {});
    const cc = all.find(c => c.source === 'nexora' && c.provider === 'claude');
    log.persistedAfterRestart = { claude: !!cc, total: all.length, nexora: all.filter(c => c.source === 'nexora').length };
    const hits = await inv('convs.search', 'xin chao', {}); log.search = hits.map(h => h.title.slice(0, 30) + ' | ' + (h.snippet || '').slice(0, 50));
    log.searchNoDiacritics = (await inv('convs.search', 'hoc viet', {})).map(h => h.title).slice(0, 3);
    await inv('convs.send', cc.id, 'Nội dung file claude.txt là gì? Trả lời ngắn.', [], {});
    for (let i = 0; i < 90; i++) { await sleep(1000); for (const ap of await inv('approvals.pending')) await inv('approvals.decide', { id: ap.id, decision: 'allow' }); const c = await inv('convs.get', cc.id); if (i > 3 && c.state === 'idle') { const r = await inv('convs.open', cc.id); log.resume = { sameSession: c.session_id === cc.session_id, last: r.items[r.items.length - 1].text }; break; } }
    const imp = all.find(c => c.source === 'claude-local'); const r1 = await inv('convs.open', imp.id); log.claudeLocalOpen = { title: imp.title, items: r1.items.length, err: r1.hydrateError };
    const cx = all.find(c => c.source === 'codex-local'); const r2 = await inv('convs.open', cx.id); log.codexLocalOpen = { title: cx.title, items: r2.items.length, err: r2.hydrateError };
    const accs = await inv('accounts.list');
    const ext = await inv('ext.get', accs.find(a => a.provider === 'codex').id, true); log.codexExt = { mcp: ext.mcp.map(m => m.name + ':' + m.status), skills: ext.skills.length, plugins: ext.plugins.length };
    const ext2 = await inv('ext.get', accs.find(a => a.provider === 'claude').id, true); log.claudeExt = { mcp: ext2.mcp.map(m => m.name + ':' + m.status), skills: ext2.skills.length, plugins: ext2.plugins.length };
    log.artifacts = (await inv('artifacts.list', {})).map(a => a.name + ':' + a.kind);
    log.usage = accs.filter(a => a.usage.windows.length).map(a => a.label + ' ' + a.usage.windows.map(w => w.metric + '=' + w.usedPercent + '%').join(' '));
    log.iso = await inv('accounts.isolation');
  } catch (e) { log.error = String(e); }
  await inv('settings.set', 'e2e2', log);
  const row = [...document.querySelectorAll('.row')].find(r => r.textContent.includes('Dùng công cụ Write')); row && row.click();
  return true;
})()
#NEXT#
(async () => { const t = [...document.querySelectorAll('.tool-h')]; t.forEach(x => x.click()); return t.length; })()
