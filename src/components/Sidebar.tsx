import { formatChatTime } from "../lib/chatTitles";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Chat, User } from "../types";
import { DEFAULT_AGENT, findAgent } from "../data/agents";
import { Logo } from "./Logo";
import LegalModal from "./LegalModal";
import SearchChatsModal from "./SearchChatsModal";
import ConfirmDialog from "./ConfirmDialog";
import darkBgLogo from "../assets/skilldara-logo-dark.png";

export interface SidebarProps {
  theme: "dark" | "light";
  planName: string;
  user: User;
  collapsed: boolean;
  mobileOpen: boolean;
  homeActive: boolean;
  /** The page being shown, so its menu item is highlighted. */
  activeView?: string;
  /** Assessments come from an organization: the item shows only for its members. */
  inOrganization?: boolean;
  /** On a college's own subdomain: its logo and name in place of SkillDARA's. */
  college?: { name: string; logoUrl: string | null } | null;
  chats: Chat[];
  currentChatId: string | null;
  userMenuOpen: boolean;
  openChatMenuId: string | null;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onGoHome: () => void;
  onOpenChat: (chatId: string) => void;
  onOpenHelpPage: (page: "help-center" | "release-notes" | "contact" | "bug-report") => void;
  onNavAction: (action: "my-agents" | "workflows" | "saved" | "settings" | "playground" | "admin" | "readiness" | "organization" | "leaderboard" | "learning-dashboard" | "assessments" | "courses" | "company-prep") => void;
  onToggleUserMenu: (e: React.MouseEvent) => void;
  onUserMenuAction: (action: "profile" | "settings" | "upgrade" | "logout") => void;
  onToggleChatMenu: (chatId: string, e: React.MouseEvent) => void;
  onRenameChat: (chatId: string, title: string) => void;
  onTogglePinChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
}

const NAV_VIEW: Record<string, string> = {
  "my-agents": "store", "learning-dashboard": "learning-dashboard", assessments: "assessments", courses: "courses", "company-prep": "company-prep",
  readiness: "readiness", leaderboard: "leaderboard", organization: "organization", admin: "admin",
};

export default function Sidebar({
  onCloseMobile,
  planName,
  user,
  collapsed,
  mobileOpen,
  homeActive,
  activeView,
  inOrganization = false,
  college = null,
  chats,
  currentChatId,
  userMenuOpen,
  openChatMenuId,
  onToggleCollapse,
  onNewChat,
  onGoHome,
  onOpenChat,
  onNavAction,
  onOpenHelpPage,
  onToggleUserMenu,
  onUserMenuAction,
  onToggleChatMenu,
  onRenameChat,
  onTogglePinChat,
  onDeleteChat,
}: SidebarProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [legalTab, setLegalTab] = useState<"terms" | "privacy" | null>(null);
  useEffect(() => {
    if (!userMenuOpen) setHelpOpen(false);
  }, [userMenuOpen]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [chatToDelete, setChatToDelete] = useState<Chat | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [menuAnchor, setMenuAnchor] = useState<HTMLButtonElement | null>(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });

  const sortedChats = [...chats].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
  const openMenuChat = sortedChats.find((chat) => chat.id === openChatMenuId);

  useLayoutEffect(() => {
    if (!openChatMenuId || !menuAnchor) return;

    const positionMenu = () => {
      const rect = menuAnchor.getBoundingClientRect();
      const menuWidth = 170;
      const menuHeight = 132;
      const viewportGap = 8;
      const top = rect.bottom + 4 + menuHeight <= window.innerHeight
        ? rect.bottom + 4
        : Math.max(viewportGap, rect.top - menuHeight - 4);

      setMenuPosition({
        top,
        left: Math.min(
          window.innerWidth - menuWidth - viewportGap,
          Math.max(viewportGap, rect.right - menuWidth),
        ),
      });
    };

    positionMenu();
    window.addEventListener("resize", positionMenu);
    document.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      document.removeEventListener("scroll", positionMenu, true);
    };
  }, [openChatMenuId, menuAnchor]);

  function startRename(chat: Chat) {
    setRenamingId(chat.id);
    setRenameValue(chat.title);
  }

  function commitRename(chatId: string) {
    onRenameChat(chatId, renameValue);
    setRenamingId(null);
  }

  return (
    <>
    <div className={`sidebar-backdrop${mobileOpen ? " open" : ""}`} onClick={onCloseMobile} aria-hidden="true" />
    <aside className={`sidebar${collapsed ? " collapsed" : ""}${mobileOpen ? " mobile-open" : ""}`} id="sidebar">
      <div className="sidebar-top">
        <button type="button" className="brand brand-home" onClick={onGoHome} aria-label="SkillDARA agents home"
          aria-current={homeActive ? "page" : undefined}>
          {college ? (
            <span className="brand-college">
              {college.logoUrl
                ? <img className="brand-college-logo" src={college.logoUrl} alt="" />
                : <span className="brand-college-initial" aria-hidden="true">{college.name.charAt(0).toUpperCase()}</span>}
              {!collapsed && (
                <span className="brand-college-text"><strong>{college.name}</strong><small>on SkillDARA</small></span>
              )}
            </span>
          ) : (
            <Logo
              variant={collapsed ? "icon" : "full"}
              size={collapsed ? 40 : 42}
              src={collapsed ? undefined : darkBgLogo}
            />
          )}
        </button>
        <button className="icon-btn sidebar-close-mobile" onClick={onCloseMobile} aria-label="Close menu">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
        <button className="icon-btn sidebar-collapse-desktop" onClick={onToggleCollapse} title="Collapse sidebar" aria-label="Collapse sidebar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="sidebar-quickrow">
        <button className="btn btn-outline btn-full new-chat-btn" onClick={onNewChat}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span className="label">New Chat</span>
        </button>
        <button
          className="icon-btn sidebar-search-btn"
          onClick={() => { onCloseMobile(); setSearchOpen(true); }}
          title="Search chats (Ctrl+K)"
          aria-label="Search chats"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.7" />
            <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="sidebar-scroll">
      <nav className="nav-list">
        <button className={`nav-item${NAV_VIEW["my-agents"] && NAV_VIEW["my-agents"] === activeView ? " active-tab" : ""}`} data-nav="my-agents" onClick={() => onNavAction("my-agents")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
              <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
              <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
              <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </span>
          <span className="label">My Agents</span>
        </button>
        <button className={`nav-item${NAV_VIEW["learning-dashboard"] && NAV_VIEW["learning-dashboard"] === activeView ? " active-tab" : ""}`} data-nav="learning-dashboard" onClick={() => onNavAction("learning-dashboard")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
              <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
              <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
              <rect x="3.5" y="15.5" width="7" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </span>
          <span className="label">My Dashboard</span>
        </button>
        {inOrganization && (
          <button className={`nav-item${NAV_VIEW["assessments"] && NAV_VIEW["assessments"] === activeView ? " active-tab" : ""}`} data-nav="assessments" onClick={() => onNavAction("assessments")}>
            <span className="nav-icon">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="5" y="3.5" width="14" height="17" rx="2" stroke="currentColor" strokeWidth="1.7" />
                <path d="M9 3.5h6v3H9zM8.5 11.5l2 2 4-4M8.5 16.5h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="label">Assessments</span>
          </button>
        )}
        <button className={`nav-item${NAV_VIEW["courses"] && NAV_VIEW["courses"] === activeView ? " active-tab" : ""}`} data-nav="courses" onClick={() => onNavAction("courses")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="12" rx="2" stroke="currentColor" strokeWidth="1.7" />
              <path d="M10.5 8.5v5l4-2.5-4-2.5zM8 20h8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="label">Courses</span>
        </button>
        <button className={`nav-item${NAV_VIEW["company-prep"] && NAV_VIEW["company-prep"] === activeView ? " active-tab" : ""}`} data-nav="company-prep" onClick={() => onNavAction("company-prep")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5h7A1.5 1.5 0 0 1 14 6.5V20M14 10h4.5a1.5 1.5 0 0 1 1.5 1.5V20M3 20h18M7.5 8.5h3M7.5 12h3M7.5 15.5h3M16.5 13.5h1M16.5 16.5h1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="label">Company Prep</span>
        </button>
        <button className={`nav-item${NAV_VIEW["readiness"] && NAV_VIEW["readiness"] === activeView ? " active-tab" : ""}`} data-nav="readiness" onClick={() => onNavAction("readiness")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
              <path d="M12 12l4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M7.5 15.5a6 6 0 019 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </span>
          <span className="label">Job Readiness</span>
        </button>
        <button className={`nav-item${NAV_VIEW["leaderboard"] && NAV_VIEW["leaderboard"] === activeView ? " active-tab" : ""}`} data-nav="leaderboard" onClick={() => onNavAction("leaderboard")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 01-10 0V4z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              <path d="M7 6H4.5a2.5 2.5 0 002.9 3.3M17 6h2.5a2.5 2.5 0 01-2.9 3.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </span>
          <span className="label">Leaderboard</span>
        </button>
        <button className={`nav-item${NAV_VIEW["organization"] && NAV_VIEW["organization"] === activeView ? " active-tab" : ""}`} data-nav="organization" onClick={() => onNavAction("organization")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 20V8l8-4 8 4v12" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              <path d="M9 20v-5h6v5M8 10.5h.01M12 10.5h.01M16 10.5h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </span>
          <span className="label">Organization</span>
        </button>
        <button className={`nav-item${NAV_VIEW["playground"] && NAV_VIEW["playground"] === activeView ? " active-tab" : ""}`} data-nav="playground" onClick={() => onNavAction("playground")}>
          <span className="nav-icon">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="label">Code Playground</span>
        </button>
        {user.isAdmin && (
          <button className={`nav-item${NAV_VIEW["admin"] && NAV_VIEW["admin"] === activeView ? " active-tab" : ""}`} data-nav="admin" onClick={() => onNavAction("admin")}>
            <span className="nav-icon">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 3l7.5 3v5.5c0 4.5-3.1 8.2-7.5 9.5-4.4-1.3-7.5-5-7.5-9.5V6L12 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M8.8 12.2l2.2 2.2 4.2-4.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="label">Admin</span>
          </button>
        )}
      </nav>

      <div className="sidebar-divider">
        <span className="label">History</span>
        <span className="history-count label">{sortedChats.length}</span>
      </div>

      <div className="history-list" id="historyList">
        {sortedChats.length === 0 ? (
          <div className="history-empty">
            No conversations yet.
            <br />
            Open an agent to get started.
          </div>
        ) : (
          sortedChats.map((c) => {
            const agent = findAgent(c.agentId) || DEFAULT_AGENT;
            const isRenaming = renamingId === c.id;
            return (
              <div key={c.id} className={`history-item${c.id === currentChatId ? " active" : ""}${openChatMenuId === c.id ? " menu-open" : ""}`}>
                <button
                  type="button"
                  className="history-item-main"
                  onClick={() => !isRenaming && onOpenChat(c.id)}
                >
                  <span className="h-dot" style={{ background: agent.color || "#365f91" }} />
                  {isRenaming ? (
                    <input
                      className="history-rename-input"
                      autoFocus
                      value={renameValue}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => commitRename(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(c.id);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                    />
                  ) : (
                    <>
                      {c.pinned && <span className="history-pin-icon" title="Pinned">📌</span>}
                      <span className="history-text">
                        <span className="history-title">{c.title}</span>
                        {/* Tells apart chats on the same subject. */}
                        <span className="history-time">{formatChatTime(c.updatedAt)}</span>
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="icon-btn history-menu-btn"
                  onClick={(e) => {
                    setMenuAnchor(e.currentTarget);
                    onToggleChatMenu(c.id, e);
                  }}
                  aria-label="Chat options"
                  aria-haspopup="menu"
                  aria-expanded={openChatMenuId === c.id}
                >
                  ⋯
                </button>
              </div>
            );
          })
        )}
      </div>
      </div>

      {openMenuChat && menuAnchor && !chatToDelete && createPortal(
        <div
          className="dropdown-panel history-menu-panel open history-menu-floating"
          style={{ top: menuPosition.top, left: menuPosition.left }}
          role="menu"
        >
          <button type="button" role="menuitem" onClick={() => startRename(openMenuChat)}>
            ✏️ Rename
          </button>
          <button type="button" role="menuitem" onClick={() => onTogglePinChat(openMenuChat.id)}>
            📌 {openMenuChat.pinned ? "Unpin Chat" : "Pin Chat"}
          </button>
          <button type="button" role="menuitem" className="danger" onClick={() => setChatToDelete(openMenuChat)}>
            🗑️ Delete
          </button>
        </div>,
        document.body,
      )}

      {chatToDelete && (
        <ConfirmDialog
          title="Delete this chat?"
          message={`"${chatToDelete.title}" and its messages will be deleted. This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setChatToDelete(null)}
          onConfirm={() => { onDeleteChat(chatToDelete.id); setChatToDelete(null); }}
        />
      )}

      <div className="sidebar-bottom">
        <button className="user-chip" onClick={onToggleUserMenu}>
          <span className="avatar">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.initial}</span>
          <span className="user-meta label">
            <span className="user-name-row">
              <span className="user-name">{user.name}</span>
              <span className={`plan-badge${planName === "Free" ? " free" : ""}`}>{planName}</span>
            </span>
            <span className="user-plan">{user.email}</span>
          </span>
          <svg className="label" width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className={`user-menu${userMenuOpen ? " open" : ""}`}>
          <div className="user-menu-head">
            <span className="avatar">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.initial}</span>
            <span className="user-menu-id">
              <span className="user-menu-name">{user.name}</span>
              <span className="user-menu-plan">{planName} plan</span>
            </span>
          </div>
          <div className="user-menu-sep" />
          <button onClick={() => onUserMenuAction("upgrade")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 3.5l2.2 5.3 5.3 2.2-5.3 2.2L12 18.5l-2.2-5.3L4.5 11l5.3-2.2L12 3.5z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            </svg>
            {planName === "Free" ? "Upgrade Plan" : "Manage Plan"}
          </button>
          <button onClick={() => onUserMenuAction("profile")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="12" cy="10" r="3" stroke="currentColor" strokeWidth="1.7" />
              <path d="M6.2 18.2c1.4-2.3 3.4-3.2 5.8-3.2s4.4.9 5.8 3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            Profile
          </button>
          <button onClick={() => onUserMenuAction("settings")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
              <path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-1.1-1.55 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00.34-1.87 1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09a1.7 1.7 0 001.55-1.1 1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06a1.7 1.7 0 001.87.34h0a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55h0a1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.87v0a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.55 1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            Settings
          </button>
          <div className="user-menu-sep" />
          <div className={`user-menu-help${helpOpen ? " open" : ""}`}>
            <button
              type="button"
              className="user-menu-help-trigger"
              aria-haspopup="menu"
              aria-expanded={helpOpen}
              onClick={(e) => {
                e.stopPropagation();
                setHelpOpen((v) => !v);
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                <circle cx="12" cy="12" r="3.6" stroke="currentColor" strokeWidth="1.7" />
                <path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" stroke="currentColor" strokeWidth="1.7" />
              </svg>
              <span className="user-menu-grow">Help</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div className="user-menu-flyout" role="menu">
              <button type="button" role="menuitem" onClick={() => onOpenHelpPage("help-center")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M9.6 9.4a2.5 2.5 0 114 2c-.9.6-1.6 1.1-1.6 2.1M12 16.9v.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                Help Center
              </button>
              <button type="button" role="menuitem" onClick={() => onOpenHelpPage("release-notes")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M4 20l1.2-4.2L16.5 4.5a2 2 0 012.8 0l.2.2a2 2 0 010 2.8L8.2 18.8 4 20zM14.5 6.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Release Notes
              </button>
              <div className="user-menu-sep" />
              <button type="button" role="menuitem" onClick={() => onOpenHelpPage("contact")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M4 7.5l8 6 8-6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Contact Support
              </button>
              <button type="button" role="menuitem" onClick={() => setLegalTab("terms")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M7 3.5h7l4 4V20a1 1 0 01-1 1H7a1 1 0 01-1-1V4.5a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  <path d="M9 12h6M9 16h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                Terms of Service
              </button>
              <button type="button" role="menuitem" onClick={() => setLegalTab("privacy")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 3l7.5 3v5.5c0 4.5-3.1 8.2-7.5 9.5-4.4-1.3-7.5-5-7.5-9.5V6L12 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
                Privacy Policy
              </button>
              <div className="user-menu-sep" />
              <button type="button" role="menuitem" onClick={() => onOpenHelpPage("bug-report")}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="8" y="8" width="8" height="11" rx="4" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M9.5 8a2.5 2.5 0 015 0M4 12h4M16 12h4M5 18l3-2M19 18l-3-2M5 6l3 2M19 6l-3 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                Report a Bug
              </button>
            </div>
          </div>
          <button onClick={() => onUserMenuAction("logout")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 4H6a2 2 0 00-2 2v12a2 2 0 002 2h3M16 8l4 4-4 4M20 12H9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Log Out
          </button>
        </div>
      </div>
      {searchOpen && createPortal(
        <SearchChatsModal chats={chats} onOpenChat={onOpenChat} onClose={() => setSearchOpen(false)} />,
        document.body,
      )}
      {legalTab && createPortal(<LegalModal key={legalTab} open initialTab={legalTab} onClose={() => setLegalTab(null)} />, document.body)}
    </aside>
    </>
  );
}
