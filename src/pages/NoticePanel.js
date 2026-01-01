import React from 'react';
import { borrowers } from '../lib/loans.js';
import { clock } from '../lib/clock.js';

// 借用须知面板：点开才加载。列出今天借过器材的人，方便值班的社工核对。
export default function NoticePanel({ now }) {
  const names = borrowers(now);
  return (
    <section className="notice">
      <h2>借用须知</h2>
      <p>每件器材当天借出，逾期未还的会在次日早八点前电话提醒。</p>
      <p>今天借过器材的人：{names.length ? names.join('、') : '还没有人借'}。</p>
      <p>面板打开时刻：{clock(now)}。</p>
    </section>
  );
}
