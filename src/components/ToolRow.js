import React from 'react';
import { clock } from '../lib/clock.js';

const STATE_TEXT = {
  in: '在柜',
  out: '已借出',
  overdue: '逾期未还',
};

export default function ToolRow({ tool }) {
  return (
    <div className={tool.state === 'in' ? 'tool' : 'tool tool--out'} data-tool={tool.id}>
      <div>
        <strong>{tool.name}</strong>
        <span> · 柜位 {tool.locker}</span>
      </div>
      <div className="tool__state">{STATE_TEXT[tool.state]}</div>
      <div>{tool.borrower ? `${tool.borrower} 借走` : '没人借'}</div>
      <div>
        {tool.dueAt ? `${clock(tool.outAt)} 借出，${clock(tool.dueAt)} 应还` : `押金 ${tool.deposit} 元`}
      </div>
    </div>
  );
}
