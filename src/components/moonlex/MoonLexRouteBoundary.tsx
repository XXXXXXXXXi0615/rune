import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import './MoonLexRouteBoundary.css';

/** Recovery remounts presentation only; it never resets or writes learning data. */
export function MoonLexRouteBoundary({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);

  return (
    <div translate="no" className="notranslate moonlex-route-boundary" style={{ display: 'contents' }}>
      <ErrorBoundary
        fallback="MoonLex 載入失敗"
        description="可以重新嘗試或返回首頁。若啟用了網頁翻譯或文字擴充功能，請先恢復原文後再試。學習資料不會因重試而重設。"
        testId="moonlex-error"
        resetKeys={[location.key, attempt]}
        onBack={() => navigate('/')}
        backLabel="返回首頁"
        onSecondary={() => setAttempt((value) => value + 1)}
        secondaryLabel="重新嘗試"
        onReload={() => window.location.reload()}
      >
        {children}
      </ErrorBoundary>
    </div>
  );
}
