import test from 'node:test';
import assert from 'node:assert/strict';
import { depositText, durationText } from '../src/lib/format.js';

test('押金写成几元', () => {
  assert.equal(depositText(50), '50 元');
});

test('时长不足一小时只写分钟', () => {
  assert.equal(durationText(45), '45 分钟');
});

test('时长整小时不写零分钟', () => {
  assert.equal(durationText(120), '2 小时');
});

test('时长带零头时小时和分钟都写', () => {
  assert.equal(durationText(135), '2 小时 15 分钟');
});
