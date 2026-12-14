import React, { useCallback, useEffect, useState } from 'react';
import { AIModeId, AuthUser, Conversation, PageId, UserPreferences } from './types/platform.ts';
import { apiFetch, setMemorySessionToken } from './services/apiClient.ts';
import { APP_ICON_URL } from './utils/assets.ts';
import { CinematicIntro } from './components/intro/CinematicIntro.tsx';
import { NameWelcomePortal } from './components/auth/NameWelcomePortal.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { HomeDashboardPage } from './components/pages/HomeDashboardPage.tsx';
import { ChatPage } from './components/pages/ChatPage.tsx';
import { ModelExplorerPage } from './components/pages/ModelExplorerPage.tsx';
import { VoiceAssistantPage } from './components/pages/VoiceAssistantPage.tsx';
import { CodingLabPage } from './components/pages/CodingLabPage.tsx';
import { NotebookWorkspacePage } from './components/pages/NotebookWorkspacePage.tsx';
import { CreativeStudioPage } from './components/pages/CreativeStudioPage.tsx';
import { ImageUnderstandingPage } from './components/pages/ImageUnderstandingPage.tsx';
import { FileIntelligencePage } from './components/pages/FileIntelligencePage.tsx';
import { ResearchCenterPage } from './components/pages/ResearchCenterPage.tsx';
import { DataAnalysisPage } from './components/pages/DataAnalysisPage.tsx';
import { ProjectWorkspacePage } from './components/pages/ProjectWorkspacePage.tsx';
import { AIAgentsPage } from './components/pages/AIAgentsPage.tsx';
import { MemoryCenterPage } from './components/pages/MemoryCenterPage.tsx';
import { ChatHistoryPage } from './components/pages/ChatHistoryPage.tsx';
import { SettingsPage } from './components/pages/SettingsPage.tsx';
import { AboutPage } from './components/pages/AboutPage.tsx';

function getInitialIntroFlag(): boolean {
  try {
    return !localStorage.getItem('strange11_intro_seen');
  } catch {
    return true;
  }
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [showIntro, setShowIntro] = useState<boolean>(getInitialIntroFlag);
  const [activePage, setActivePage] = useState<PageId>('chat');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingQuickPrompt, setPendingQuickPrompt] = useState<string | null>(null);
  const [pendingChatMode, setPendingChatMode] = useState<AIModeId | null>(null);
  const [pendingChatModel, setPendingChatModel] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser | null }>('/api/auth/me')
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        try {
          const cached = localStorage.getItem('strange11_static_user');
          if (cached) {
            setUser(JSON.parse(cached) as AuthUser);
            return;
          }
        } catch {
          // ignore storage errors
        }
        setUser(null);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshConversations = useCallback(
    async (queryOverride?: string) => {
      if (!user) {
        setConversations([]);
        return;
      }
      const q = (queryOverride !== undefined ? queryOverride : searchQuery).trim();
      const qs = q ? `?q=${encodeURIComponent(q)}` : '';
      try {
        const res = await apiFetch<{ conversations: Conversation[] }>(`/api/conversations${qs}`);
        setConversations(res.conversations);
      } catch {
        // Keep current list on transient fetch errors
      }
    },
    [user, searchQuery]
  );

  useEffect(() => {
    if (!user) {
      setConversations([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void refreshConversations();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [user, searchQuery, refreshConversations]);

  // Sync Dark / Light mode and Reduced Motion classes on documentElement
  useEffect(() => {
    const root = document.documentElement;
    const isDark = !user || user.preferences.theme !== 'light';
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');

    if (user?.preferences.reducedMotion) root.classList.add('reduced-motion');
    else root.classList.remove('reduced-motion');
  }, [user]);

  const handleUpdatePreferences = async (prefs: Partial<UserPreferences>) => {
    if (!user) return;
    const optimistic: AuthUser = {
      ...user,
      preferences: { ...user.preferences, ...prefs },
    };
    setUser(optimistic);
    if (user.id === 'static-browser-user') {
      try {
        localStorage.setItem('strange11_static_user', JSON.stringify(optimistic));
      } catch {
        // ignore storage errors
      }
      return;
    }
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferences: prefs }),
      });
      setUser(res.user);
    } catch {
      // Keep optimistic update on transient network failures
    }
  };

  const handleToggleTheme = async () => {
    if (!user) return;
    const nextTheme = user.preferences.theme === 'dark' ? 'light' : 'dark';
    await handleUpdatePreferences({ theme: nextTheme });
  };

  const handleToggleMemory = async (enabled: boolean) => {
    if (!user) return;
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ memoryEnabled: enabled }),
    });
    setUser(res.user);
  };

  const handleNewChat = (opts?: { mode?: AIModeId; model?: string }) => {
    setActiveConversationId(null);
    setPendingQuickPrompt(null);
    setPendingChatMode(opts?.mode ?? null);
    setPendingChatModel(opts?.model ?? null);
    setActivePage('chat');
  };

  const handleSelectConversation = (convId: string) => {
    setActiveConversationId(convId);
    setActivePage('chat');
  };

  const handleTogglePinConversation = async (conv: Conversation) => {
    try {
      await apiFetch(`/api/conversations/${conv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !conv.pinned }),
      });
      await refreshConversations();
    } catch {
      // Ignore error
    }
  };

  const handleRenameConversation = async (convId: string, newTitle: string) => {
    const clean = newTitle.trim();
    if (!clean) return;
    try {
      await apiFetch(`/api/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: clean }),
      });
      await refreshConversations();
    } catch {
      // Ignore error
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiFetch(`/api/conversations/${convId}`, { method: 'DELETE' });
      if (activeConversationId === convId) {
        setActiveConversationId(null);
      }
      await refreshConversations();
    } catch {
      // Ignore error
    }
  };

  if (booting) {
    return (
      <div className="min-h-[100dvh] bg-[#05070B] text-slate-200 flex items-center justify-center">
        <div className="text-center space-y-3">
          <img
            src={APP_ICON_URL}
            alt="STRANGE 11"
            className="w-12 h-12 rounded-xl mx-auto"
            referrerPolicy="no-referrer"
          />
          <div className="font-display text-lg font-semibold tracking-tight text-white">
            STRANGE 11
          </div>
          <div className="text-xs text-slate-400">Initializing platform...</div>
        </div>
      </div>
    );
  }

  return (
    <>
      {!user ? (
        <NameWelcomePortal
          onReady={(u) => {
            setUser(u);
            setActivePage('chat');
          }}
          onReplayIntro={() => setShowIntro(true)}
        />
      ) : (
        <AppShell
          user={user}
          activePage={activePage}
          conversations={conversations}
          activeConversationId={activeConversationId}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onNewChat={handleNewChat}
          onSelectConversation={handleSelectConversation}
          onTogglePinConversation={(conv) => void handleTogglePinConversation(conv)}
          onRenameConversation={(convId, newTitle) =>
            void handleRenameConversation(convId, newTitle)
          }
          onDeleteConversation={(convId) => void handleDeleteConversation(convId)}
          onNavigate={(page) => setActivePage(page)}
          onToggleTheme={() => void handleToggleTheme()}
        >
          {activePage === 'dashboard' && (
            <HomeDashboardPage
              user={user}
              onNavigate={(page) => setActivePage(page)}
              onNewChat={(model) => handleNewChat({ model })}
              onStartMode={(mode, model) => handleNewChat({ mode, model })}
              onQuickPrompt={(prompt, mode, model) => {
                setActiveConversationId(null);
                setPendingChatMode(mode ?? null);
                setPendingChatModel(model ?? null);
                setPendingQuickPrompt(prompt);
                setActivePage('chat');
              }}
              onOpenConversation={(convId) => {
                setActiveConversationId(convId);
                setActivePage('chat');
              }}
            />
          )}
          {activePage === 'chat' && (
            <ChatPage
              user={user}
              activeConversationId={activeConversationId}
              initialPrompt={pendingQuickPrompt}
              onConsumeInitialPrompt={() => setPendingQuickPrompt(null)}
              initialMode={pendingChatMode}
              onConsumeInitialMode={() => setPendingChatMode(null)}
              initialModel={pendingChatModel}
              onConsumeInitialModel={() => setPendingChatModel(null)}
              onConversationCreatedOrUpdated={(convId) => {
                setActiveConversationId(convId);
                void refreshConversations();
              }}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}
          {activePage === 'models' && <ModelExplorerPage />}
          {activePage === 'voice' && (
            <VoiceAssistantPage
              user={user}
              onUpdatePreferences={handleUpdatePreferences}
              onOpenConversation={handleSelectConversation}
            />
          )}
          {activePage === 'coding-lab' && (
            <CodingLabPage onNavigate={(page) => setActivePage(page)} />
          )}
          {activePage === 'notebooks' && <NotebookWorkspacePage />}
          {activePage === 'creative' && <CreativeStudioPage />}
          {activePage === 'vision' && <ImageUnderstandingPage />}
          {activePage === 'files' && <FileIntelligencePage />}
          {activePage === 'research' && <ResearchCenterPage />}
          {activePage === 'data' && <DataAnalysisPage />}
          {activePage === 'projects' && (
            <ProjectWorkspacePage
              onNavigate={(page) => setActivePage(page)}
              onOpenConversation={(convId) => {
                setActiveConversationId(convId);
                setActivePage('chat');
              }}
            />
          )}
          {activePage === 'agents' && <AIAgentsPage />}
          {activePage === 'memory' && (
            <MemoryCenterPage
              memoryEnabled={user.memoryEnabled}
              onToggleMemory={handleToggleMemory}
            />
          )}
          {activePage === 'history' && (
            <ChatHistoryPage
              onOpenConversation={(convId) => {
                setActiveConversationId(convId);
                setActivePage('chat');
              }}
            />
          )}
          {activePage === 'settings' && (
            <SettingsPage
              user={user}
              onUserUpdated={(u) => setUser(u)}
              onReplayIntro={() => setShowIntro(true)}
              onAccountDeleted={() => {
                setMemorySessionToken(null);
                setUser(null);
                setConversations([]);
                setActiveConversationId(null);
                setActivePage('chat');
              }}
            />
          )}
          {activePage === 'about' && (
            <AboutPage onReplayIntro={() => setShowIntro(true)} />
          )}
        </AppShell>
      )}

      {showIntro && <CinematicIntro onComplete={() => setShowIntro(false)} />}
      <OfflineIndicator />
    </>
  );
}

export default App;
