import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ConversationList } from '@/components/chat/ConversationList';
import { isChatMomentRoute } from '@/utils/chatRoutes';
import { useChatShell } from '@/components/chat/ChatShell';
import { useReplyActionsStore } from '@/features/chat/replyActionsStore';
import { matchesBookmarkHistoryFilter, type HistorySidebarFilter } from '@/features/chat/historySidebarFilter';
import { useAppStore } from '@/store/useAppStore';
import './ChatHistorySidebar.css';

function MomentsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="7" width="13" height="13" rx="2.4" />
      <path d="M17 7V6.2A2.2 2.2 0 0 0 14.8 4H6.2A2.2 2.2 0 0 0 4 6.2v8.6A2.2 2.2 0 0 0 6.2 17H7" />
      <circle cx="13.2" cy="12.2" r="1.7" />
      <path d="m16.6 16.2-2.1-2.2-2.3 2.4H8.8l3.2-3.4" />
    </svg>
  );
}

export function ChatHistorySidebar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const momentsActive = isChatMomentRoute(pathname);
  const shell = useChatShell();
  const bookmarks = useReplyActionsStore((state) => state.bookmarks);
  const conversations = useAppStore((state) => state.conversations || []);

  const closeIfNeeded = () => shell.closeDrawer();

  const renderBookmarks = (filter: HistorySidebarFilter) => {
    const visible = bookmarks.filter((item) => {
      const conversation = conversations.find((entry) => entry.id === item.conversationId && !entry.deletedAt);
      return matchesBookmarkHistoryFilter(conversation, filter);
    });
    if (filter !== 'all' && visible.length === 0) return null;
    return (
      <section className="chat-history-bookmarks" data-testid="chat-history-bookmarks" aria-label="收藏">
        <div className="chat-history-group-label">收藏</div>
        {visible.length === 0 ? (
          <p className="chat-history-bookmarks-empty">還沒有收藏</p>
        ) : visible.map((item) => (
          <button
            type="button"
            key={item.id}
            className="chat-history-bookmark"
            data-testid="chat-history-bookmark"
            onClick={() => {
              navigate(`/chat/${item.conversationId}#msg-${item.messageId}`);
              closeIfNeeded();
            }}
          >
            <svg className="chat-history-bookmark-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 4.5h10a1.5 1.5 0 0 1 1.5 1.5v13L12 16.2 5.5 19V6A1.5 1.5 0 0 1 7 4.5Z" />
            </svg>
            <span className="chat-history-bookmark-title">{item.title}</span>
          </button>
        ))}
      </section>
    );
  };

  return (
    <aside
      className="cw-sidebar chat-history-sidebar"
      data-testid="chat-history-sidebar"
      aria-label="聊天紀錄"
      id="chat-history-sidebar"
    >
      <div className="chat-history-top">
        {shell.isMobile ? (
          <NavLink
            to="/chat/moments"
            className={({ isActive }) => `chat-history-moments${isActive || momentsActive ? ' is-active' : ''}`}
            aria-label="朋友圈"
            title="朋友圈"
            data-testid="chat-history-moments"
            onClick={closeIfNeeded}
          >
            <MomentsIcon />
          </NavLink>
        ) : null}
        <button
          type="button"
          className="chat-history-collapse"
          onClick={shell.isMobile ? shell.closeDrawer : shell.toggleCollapsed}
          aria-label={shell.isMobile ? '關閉聊天紀錄' : shell.collapsed ? '展開側欄' : '收起側欄'}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {shell.isMobile
              ? <path d="m6 6 12 12M18 6 6 18" />
              : <path d={shell.collapsed ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'} />}
          </svg>
        </button>
      </div>

      <button
        type="button"
        className="chat-history-new"
        data-testid="chat-history-new"
        onClick={() => shell.goToNewChat()}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>新對話</span>
      </button>

      <ConversationList
        variant="history"
        compact
        enableProjects
        onSelect={(id) => {
          navigate(`/chat/${id}`);
          closeIfNeeded();
        }}
        onRequestNewChat={(projectId) => shell.goToNewChat(projectId)}
        listFooter={renderBookmarks}
      />
    </aside>
  );
}
