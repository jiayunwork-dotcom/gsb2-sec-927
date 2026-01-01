import React, { Suspense, useMemo, useState } from 'react';
import ToolRow from './components/ToolRow.js';
import { nowMinutes } from './lib/clock.js';
import { toolStates } from './lib/loans.js';

const NoticePanel = React.lazy(() => import('./pages/NoticePanel.js'));

export default function App({ now = nowMinutes() }) {
  const [showNotice, setShowNotice] = useState(false);
  const tools = useMemo(() => toolStates(now), [now]);
  const board = process.env.REACT_APP_BOARD_NAME || '创客空间工具墙';

  return (
    <main className="wall">
      <header className="wall__head">
        <h1>{board}</h1>
        <button type="button" onClick={() => setShowNotice((value) => !value)}>
          {showNotice ? '收起须知' : '借用须知'}
        </button>
      </header>
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} />
      ))}
      {showNotice ? (
        <Suspense fallback={<p className="notice">须知加载中…</p>}>
          <NoticePanel now={now} />
        </Suspense>
      ) : null}
    </main>
  );
}
