import { LOANS } from '../data/loans.js';
import { TOOLS } from '../data/tools.js';

// 每件器材当前的状态：在柜、已借出、逾期未还。
// - 没有借出记录：在柜；
// - 有记录且还没到归还时刻：已借出；
// - 有记录且已经过了归还时刻：逾期未还。
export function toolStates(now) {
  return TOOLS.map((tool) => {
    const loan = LOANS.find((item) => item.toolId === tool.id);
    if (!loan) {
      return { ...tool, state: 'in', borrower: null, outAt: null, dueAt: null };
    }
    const overdue = now > loan.dueAt;
    return {
      ...tool,
      state: overdue ? 'overdue' : 'out',
      borrower: loan.borrower,
      outAt: loan.outAt,
      dueAt: loan.dueAt,
    };
  });
}

// 状态为逾期未还的器材，按归还时刻从早到晚排。
export function overdueList(now) {
  return toolStates(now)
    .filter((item) => item.state === 'overdue')
    .sort((a, b) => a.dueAt - b.dueAt);
}

// 借出记录里借用人的称呼，去重后按首次出现的先后排。
export function borrowers(now) {
  const seen = [];
  for (const item of toolStates(now)) {
    if (item.borrower && !seen.includes(item.borrower)) seen.push(item.borrower);
  }
  return seen;
}
