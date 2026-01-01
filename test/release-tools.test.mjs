import test from 'node:test';
import assert from 'node:assert/strict';
import { declaredFiles } from '../scripts/ship.mjs';
import { srcPath } from '../scripts/landed.mjs';

test('发布清单：去掉开头的斜杠，files 和 entrypoints 一起算，去重后排序', () => {
  const files = declaredFiles({
    files: { 'main.js': '/static/js/main.abc.js', 'main.css': '/static/css/main.abc.css' },
    entrypoints: ['/static/css/main.abc.css', '/static/js/main.abc.js'],
  });
  assert.deepEqual(files, ['static/css/main.abc.css', 'static/js/main.abc.js']);
});

test('源文件路径：相对 src 的写法补上 src/，依赖和打包器运行时不算', () => {
  assert.equal(srcPath('lib/clock.js'), 'src/lib/clock.js');
  assert.equal(srcPath('pages/NoticePanel.js'), 'src/pages/NoticePanel.js');
  assert.equal(srcPath('index.css'), 'src/index.css');
  assert.equal(srcPath('../node_modules/react/index.js'), null);
  assert.equal(srcPath('../webpack/bootstrap'), null);
});
