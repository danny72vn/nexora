import { useEffect } from 'react';
import { setLang } from './i18nDom';
import { WorkflowsPage } from './pages/Workflows';
import { ReposPage } from './pages/Repos';
import { CommunityPage, LoginGate, useCloud, startCommunityWatch, LearnPage } from './pages/Community';
import { FeedbackHost } from './components/Contact';
import { call } from './api';
import { useStore, set, setUI, newConv, getState, openConv } from './state';
import { TopBar, StatusBar, DevPanel, SpaceTabs } from './components/Shell';
import { Home } from './pages/Home';
import { NotesPage, NoteHost } from './pages/Notes';
import { MediaPage } from './pages/Media';
import { GuidePage } from './pages/Guide';
import { Intro } from './components/Intro';
import { Mascot, NexoHello } from './components/Nexo';
import { PermsHost } from './pages/Monitor';
import { VoicePickerHost } from './components/Voice';
import { UsageTracker } from './components/UsageShare';
import { MoveConvHost } from './components/Sidebar';
import { TourHost } from './components/Tour';
import { ScheduleHost } from './components/Schedule';
import { WhatsNewHost } from './components/WhatsNew';
import { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/Chat';
import { RightPanel } from './components/RightPanel';
import { ExtensionsPage } from './pages/Extensions';
import { ProjectsPage } from './pages/Projects';
import { SettingsPage } from './pages/Settings';
import { MenuHost, PromptHost, ToastHost, toastErr, fmtDate, Boundary, TipHost } from './components/ui';
import { ProvBadge, Icon } from './components/Icon';
import { QuotaBar } from './components/Quota';

export function App() {
  const ready = useStore(s => s.ready); const page = useStore(s => s.page); const ui = useStore(s => s.ui); const cloud = useCloud();
  useEffect(() => {
    const h = (e: any) => {
      const { ch, p } = e.detail; if (ch !== 'shortcut') return;
      if (p === 'new') newConv(getState().ui.providerFilter === 'codex' ? 'codex' : 'claude').catch(toastErr);
      else if (p.startsWith('mode:')) setUI({ mode: p.slice(5), ...(p !== 'mode:focus' ? { leftOpen: true } : {}) });
      else if (p === 'toggle:left') setUI({ leftOpen: !getState().ui.leftOpen, mode: getState().ui.mode === 'focus' ? 'standard' : getState().ui.mode });
      else if (p === 'toggle:right') setUI({ rightOpen: !getState().ui.rightOpen, mode: getState().ui.mode === 'focus' ? 'standard' : getState().ui.mode });
      else if (p === 'search') { if (getState().ui.mode === 'focus' || !getState().ui.leftOpen) setUI({ mode: 'standard', leftOpen: true }); }
    };
    window.addEventListener('nexora', h); return () => window.removeEventListener('nexora', h);
  }, []);
  useEffect(() => { setLang(ui.lang).catch(() => {}); }, [ui.lang]);
  useEffect(() => { if (ready) call('app.setReady').catch(() => {}); }, [ready]);
  if (!ready) return <Intro ready={false} onDone={() => {}} />;
  const focus = ui.mode === 'focus';
  const showLeft = !focus && ui.leftOpen && page === 'chat';
  const showRight = !focus && ui.rightOpen && page === 'chat';
  return (
    <div className="app">
      <TopBar />
      <div className="body">
        {showLeft && <Sidebar />}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <SpaceTabs />
          <div style={{ flex: 1, minHeight: 0, display: 'flex' }}><Boundary key={page} label="Trang này gặp lỗi hiển thị">
            {page === 'chat' && <ChatArea />}
            {page === 'monitor' && <div className="main"><Home /></div>}
            {page === 'extensions' && <div className="main"><ExtensionsPage /></div>}
            {page === 'projects' && <div className="main"><ProjectsPage /></div>}
            {page === 'settings' && <div className="main"><SettingsPage /></div>}
            {page === 'home' && <div className="main"><Home /></div>}
            {page === 'notes' && <div className="main"><NotesPage /></div>}
            {page === 'media' && <div className="main"><MediaPage /></div>}
            {page === 'guide' && <div className="main"><GuidePage /></div>}
            {page === 'flows' && <div className="main"><WorkflowsPage /></div>}
            {page === 'repos' && <div className="main"><ReposPage /></div>}
            {page === 'learn' && <div className="main"><LearnPage /></div>}
          </Boundary></div>
          {ui.mode === 'developer' && page === 'chat' && <Boundary label="Developer panel gặp lỗi"><DevPanel /></Boundary>}
        </div>
        {showRight && <Boundary label="Panel phải gặp lỗi"><RightPanel /></Boundary>}
      </div>
      <StatusBar />
      <MenuHost /><PromptHost /><ToastHost /><TipHost /><FeedbackHost /><NoteHost /><Mascot /><NexoHello /><PermsHost /><VoicePickerHost /><UsageTracker /><MoveConvHost /><TourHost /><ScheduleHost /><WhatsNewHost />
    </div>
  );
}
