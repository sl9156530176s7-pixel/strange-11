import React, { useState } from 'react';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  Code2,
  Cpu,
  Database,
  FileText,
  FolderKanban,
  Globe,
  Home,
  Image,
  Info,
  Menu,
  MessageSquarePlus,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  ScanEye,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AuthUser, Conversation, PageId } from '../../types/platform.ts';
import { APP_ICON_URL } from '../../utils/assets.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface WorkspaceLink {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORKSPACE_LINKS: WorkspaceLink[] = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'models', label: 'AI Modes & Models', icon: Cpu },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'files', label: 'Library / Files', icon: FileText },
  { id: 'coding-lab', label: 'Coding Lab', icon: Code2 },
  { id: 'notebooks', label: 'Notebooks', icon: BookOpen },
  { id: 'research', label: 'Research Center', icon: Globe },
  { id: 'data', label: 'Data Analysis', icon: Database },
  { id: 'creative', label: 'Creative Studio', icon: Image },
  { id: 'vision', label: 'Image Understanding', icon: ScanEye },
  { id: 'agents', label: 'AI Agents', icon: Bot },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'voice', label: 'Voice Studio', icon: Mic },
];

const PAGE_LABELS: Record<PageId, string> = {
  dashboard: 'Home',
  chat: 'STRANGE 11',
  models: 'AI Modes & Models',
  voice: 'Voice Studio',
  'coding-lab': 'Coding Lab',
  notebooks: 'Notebook Workspace',
  creative: 'Creative Studio',
  vision: 'Image Understanding',
  files: 'Library & Files',
  research: 'Research Center',
  data: 'Data Analysis',
  projects: 'Projects',
  agents: 'AI Agents',
  memory: 'Memory Center',
  history: 'Chat History',
  settings: 'Settings',
  about: 'About STRANGE 11',
};

interface AppShellProps {
  user: AuthUser;
  activePage: PageId;
  conversations: Conversation[];
  activeConversationId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectConversation: (convId: string) => void;
  onTogglePinConversation: (conv: Conversation) => void;
  onRenameConversation: (convId: string, newTitle: string) => void;
  onDeleteConversation: (convId: string) => void;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activePage,
  conversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onTogglePinConversation,
  onRenameConversation,
  onDeleteConversation,
  onNavigate,
  onToggleTheme,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const pinnedChats = conversations.filter((c) => c.pinned);
  const recentChats = conversations.filter((c) => !c.pinned);

  const handleNav = (page: PageId) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const handleOpenChat = (convId: string) => {
    onSelectConversation(convId);
    setMobileOpen(false);
  };

  const handleStartNewChat = () => {
    onNewChat();
    setMobileOpen(false);
  };

  const renderChatRow = (conv: Conversation) => {
    const isActive = activePage === 'chat' && activeConversationId === conv.id;
    const isEditing = editingConvId === conv.id;

    if (isEditing) {
      return (
        <div key={conv.id} className="flex items-center gap-1 px-2 py-1">
          <input
            type="text"
            value={editingTitle}
            autoFocus
            onChange={(e) => setEditingTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && editingTitle.trim()) {
                onRenameConversation(conv.id, editingTitle.trim());
                setEditingConvId(null);
              } else if (e.key === 'Escape') {
                setEditingConvId(null);
              }
            }}
            className="flex-1 min-w-0 rounded-lg border border-sky-500 bg-white dark:bg-[#05070B] px-2 py-1 text-xs text-slate-900 dark:text-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (editingTitle.trim()) {
                onRenameConversation(conv.id, editingTitle.trim());
              }
              setEditingConvId(null);
            }}
            className="p-1 text-sky-400 hover:text-sky-300 cursor-pointer"
            aria-label="Save title"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    return (
      <div
        key={conv.id}
        className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${
          isActive
            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-medium'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#10182A]'
        }`}
      >
        <button
          type="button"
          onClick={() => handleOpenChat(conv.id)}
          className="flex-1 min-w-0 text-left truncate cursor-pointer"
        >
          {conv.title}
        </button>

        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingConvId(conv.id);
              setEditingTitle(conv.title);
            }}
            className="p-1 rounded text-slate-400 hover:text-sky-400 cursor-pointer"
            title="Rename chat"
            aria-label="Rename chat"
          >
            <Pencil className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onTogglePinConversation(conv)}
            className={`p-1 rounded cursor-pointer ${
              conv.pinned ? 'text-sky-400' : 'text-slate-400 hover:text-sky-400'
            }`}
            title={conv.pinned ? 'Unpin' : 'Pin chat'}
            aria-label={conv.pinned ? 'Unpin chat' : 'Pin chat'}
          >
            <Pin className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteConversation(conv.id)}
            className="p-1 rounded text-slate-400 hover:text-red-400 cursor-pointer"
            title="Delete chat"
            aria-label="Delete chat"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  const renderSidebar = (isMobile: boolean) => {
    const isExpanded = isMobile || !collapsed;

    return (
      <div className="flex h-full flex-col bg-white dark:bg-[#080C16] border-r border-slate-200 dark:border-slate-800/80">
        {/* Top Header */}
        <div className="flex h-14 items-center justify-between px-3 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
          <button
            type="button"
            onClick={handleStartNewChat}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <img
              src={APP_ICON_URL}
              alt="STRANGE 11"
              className="w-8 h-8 rounded-lg shrink-0"
              referrerPolicy="no-referrer"
            />
            {isExpanded && (
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                STRANGE 11
              </span>
            )}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* New Chat + Search */}
        <div className="p-2.5 space-y-2 shrink-0">
          <button
            type="button"
            onClick={handleStartNewChat}
            title="New Chat"
            className={`w-full flex items-center ${
              isExpanded ? 'justify-between px-3' : 'justify-center px-0'
            } py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-500 text-xs font-semibold transition-colors min-h-[40px] cursor-pointer`}
          >
            <span className={`inline-flex items-center gap-2 ${isExpanded ? '' : 'justify-center'}`}>
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              {isExpanded && <span>New Chat</span>}
            </span>
          </button>

          {isExpanded && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search chats..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#05070B] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}
        </div>

        {/* Scrollable History + Tools */}
        <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
          {isExpanded && pinnedChats.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Pinned Chats
              </div>
              {pinnedChats.map(renderChatRow)}
            </div>
          )}

          {isExpanded && (
            <div className="space-y-1">
              <div className="px-2.5 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
                <span>Recent Conversations</span>
                {recentChats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleNav('history')}
                    className="text-sky-500 hover:underline cursor-pointer"
                  >
                    All
                  </button>
                )}
              </div>
              {recentChats.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-slate-500">
                  {searchQuery ? 'No matching chats' : 'Start a new conversation above'}
                </div>
              ) : (
                recentChats.slice(0, 14).map(renderChatRow)
              )}
            </div>
          )}

          {/* Workspace Capabilities */}
          <div className="space-y-0.5 pt-2 border-t border-slate-200 dark:border-slate-800/80">
            {isExpanded && (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Workspace &amp; Tools
              </div>
            )}
            {WORKSPACE_LINKS.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  title={!isExpanded ? item.label : undefined}
                  className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer min-h-[38px] ${
                    active
                      ? 'bg-gradient-to-r from-sky-500/15 to-violet-500/10 text-sky-600 dark:text-sky-300 border border-sky-500/25'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#10182A] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  } ${!isExpanded ? 'justify-center' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {isExpanded && <span className="truncate whitespace-nowrap">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Settings, About & Profile */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 p-2.5 space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            title={!isExpanded ? 'Settings' : undefined}
            className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              activePage === 'settings'
                ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#10182A] hover:text-slate-900 dark:hover:text-slate-100'
            } ${!isExpanded ? 'justify-center' : ''}`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {isExpanded && <span>Settings</span>}
          </button>

          <button
            type="button"
            onClick={() => handleNav('about')}
            title={!isExpanded ? 'About STRANGE 11' : undefined}
            className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              activePage === 'about'
                ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#10182A] hover:text-slate-900 dark:hover:text-slate-100'
            } ${!isExpanded ? 'justify-center' : ''}`}
          >
            <Info className="w-4 h-4 shrink-0" />
            {isExpanded && <span>About STRANGE 11</span>}
          </button>

          <div
            className={`pt-2 mt-1 border-t border-slate-200 dark:border-slate-800/80 flex items-center ${
              isExpanded ? 'justify-between px-2' : 'justify-center'
            }`}
          >
            {isExpanded && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate">Personal Workspace</div>
              </div>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer shrink-0"
              title={user.preferences.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
            >
              {user.preferences.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-50 dark:bg-[#05070B] text-slate-900 dark:text-slate-100">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-72'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile slide-out drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#080C16]/90 backdrop-blur-md px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 -ml-1 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap">
              {PAGE_LABELS[activePage]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            {activePage !== 'chat' && (
              <button
                type="button"
                onClick={handleStartNewChat}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto min-h-0">{children}</main>
      </div>
    </div>
  );
};
