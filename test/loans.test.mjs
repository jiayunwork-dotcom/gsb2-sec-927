import test from 'node:test';
import assert from 'node:assert/strict';
import { toolStates, overdueList, borrowers } from '../src/lib/loans.js';

test('没到归还时刻算已借出，过了算逾期未还', () => {
  const before = toolStates(11 * 60);
  const after = toolStates(13 * 60);
  assert.equal(before.find((item) => item.id === 'printer-01').state, 'out');
  assert.equal(after.find((item) => item.id === 'printer-01').state, 'overdue');
});

test('逾期列表按应还时刻从早到晚', () => {
  assert.deepEqual(overdueList(17 * 60).map((item) => item.id), ['printer-01', 'iron-03', 'caliper-04']);
});

test('借用人按首次出现的先后去重', () => {
  assert.deepEqual(borrowers(17 * 60), ['机械组老周', '电子组小陈', '模型组阿梅']);
});

test('没有借出记录的器材在柜', () => {
  const scope = toolStates(9 * 60).find((item) => item.id === 'scope-02');
  assert.equal(scope.state, 'in');
  assert.equal(scope.borrower, null);
});
