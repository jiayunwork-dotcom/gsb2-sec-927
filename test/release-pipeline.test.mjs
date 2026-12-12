import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SourceMapGenerator } from 'source-map';
import { stripSources } from '../scripts/strip-sources.mjs';
import { landed, mapPathFor } from '../scripts/landed.mjs';
import { ship } from '../scripts/ship.mjs';

// 造一个最小发布包：static 下两个脚本一个样式，各自带 .map、sourceMappingURL 引用，
// 清单里也登记着 .map，和 react-scripts build 的产物结构一致。
async function makeFixture(root) {
  const dist = path.join(root, 'build');
  const jsDir = path.join(dist, 'static/js');
  const cssDir = path.join(dist, 'static/css');
  await mkdir(jsDir, { recursive: true });
  await mkdir(cssDir, { recursive: true });

  const mainJs = 'static/js/main.abc.js';
  const chunkJs = 'static/js/0.def.chunk.js';
  const mainCss = 'static/css/main.abc.css';

  const mapFor = (file, source) => {
    const gen = new SourceMapGenerator({ file });
    gen.addMapping({
      generated: { line: 1, column: 0 },
      original: { line: 1, column: 0 },
      source,
    });
    gen.setSourceContent(source, '// src 源码原文和注释，不该出现在发布目录\n');
    return gen.toString();
  };

  await writeFile(path.join(dist, mainJs), `var main = 1;\n//# sourceMappingURL=main.abc.js.map\n`);
  await writeFile(path.join(dist, chunkJs), `var chunk = 1;\n//# sourceMappingURL=0.def.chunk.js.map\n`);
  await writeFile(path.join(dist, mainCss), `.a{color:red}\n/*# sourceMappingURL=main.abc.css.map*/`);
  await writeFile(path.join(dist, `${mainJs}.map`), mapFor(mainJs, 'lib/clock.js'));
  await writeFile(path.join(dist, `${chunkJs}.map`), mapFor(chunkJs, 'pages/NoticePanel.js'));
  await writeFile(path.join(dist, `${mainCss}.map`), mapFor(mainCss, 'index.css'));
  await writeFile(path.join(jsDir, 'main.abc.js.LICENSE.txt'), '/* @license react */\n');
  await writeFile(
    path.join(dist, 'index.html'),
    '<!doctype html><html><body><div id="root"></div></body></html>',
  );
  await writeFile(
    path.join(dist, 'asset-manifest.json'),
    JSON.stringify(
      {
        files: {
          'main.css': '/static/css/main.abc.css',
          'main.js': '/static/js/main.abc.js',
          'static/js/0.def.chunk.js': '/static/js/0.def.chunk.js',
          'index.html': '/index.html',
          'main.abc.css.map': '/static/css/main.abc.css.map',
          'main.abc.js.map': '/static/js/main.abc.js.map',
          '0.def.chunk.js.map': '/static/js/0.def.chunk.js.map',
        },
        entrypoints: ['static/css/main.abc.css', 'static/js/main.abc.js'],
      },
      null,
      2,
    ),
  );
  return { dist, mapsDir: path.join(root, 'sourcemaps'), mainJs, chunkJs, mainCss };
}

async function withRoot(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'release-pipeline-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('stripSources：.map 搬到发布目录之外，build 里一个映射都不留', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    const report = await stripSources(fx.dist, fx.mapsDir);
    assert.deepEqual(report.movedMaps, [
      'static/css/main.abc.css.map',
      'static/js/0.def.chunk.js.map',
      'static/js/main.abc.js.map',
    ]);
    const manifest = JSON.parse(await readFile(path.join(fx.dist, 'asset-manifest.json'), 'utf8'));
    const listed = [...Object.values(manifest.files), ...manifest.entrypoints];
    assert.ok(listed.every((url) => !url.endsWith('.map')));
    const { readdir } = await import('node:fs/promises');
    const walk = async (dir) => {
      const out = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...(await walk(full)));
        else out.push(full);
      }
      return out;
    };
    const all = await walk(fx.dist);
    assert.ok(all.every((file) => !file.endsWith('.map')), 'build 里不能有 .map');
    assert.ok(
      await readFile(path.join(fx.mapsDir, 'static/js/main.abc.js.map'), 'utf8'),
      '映射原样保留在发布目录之外',
    );
  });
});

test('stripSources：JS 行注释和 CSS 块注释里的 sourceMappingURL 都被删掉，源码原文读不到', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await stripSources(fx.dist, fx.mapsDir);
    const js = await readFile(path.join(fx.dist, fx.mainJs), 'utf8');
    const chunk = await readFile(path.join(fx.dist, fx.chunkJs), 'utf8');
    const css = await readFile(path.join(fx.dist, fx.mainCss), 'utf8');
    assert.doesNotMatch(js, /sourceMappingURL/);
    assert.doesNotMatch(chunk, /sourceMappingURL/);
    assert.doesNotMatch(css, /sourceMappingURL/);
    assert.equal(js, 'var main = 1;\n');
    assert.equal(css, '.a{color:red}\n');
    // 映射里的 sourcesContent 带注释原文，只许留在发布目录之外。
    assert.ok(!js.includes('src 源码原文') && !css.includes('src 源码原文'));
    const keptMap = await readFile(path.join(fx.mapsDir, `${fx.mainJs}.map`), 'utf8');
    assert.ok(keptMap.includes('src 源码原文'));
  });
});

test('stripSources：映射目录放在发布目录里面直接拒绝', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await assert.rejects(
      stripSources(fx.dist, path.join(fx.dist, 'sourcemaps')),
      /必须在发布目录/,
    );
  });
});

test('stripSources：重跑会清掉上一轮残留的映射，不把陈旧映射留给 landed', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await stripSources(fx.dist, fx.mapsDir);
    assert.ok(
      await readFile(path.join(fx.mapsDir, 'static/js/0.def.chunk.js.map'), 'utf8'),
      '第一轮的 chunk 映射在映射目录里',
    );
    // 模拟第二轮 react-scripts build：chunk 被摇树去掉，不再产出它的映射，
    // 但先往 build 里放回另外两个映射（真实构建每次都会重新生成全部保留产物）。
    await writeFile(
      path.join(fx.dist, 'static/js/main.abc.js.map'),
      await readFile(path.join(fx.mapsDir, 'static/js/main.abc.js.map')),
    );
    await writeFile(
      path.join(fx.dist, 'static/css/main.abc.css.map'),
      await readFile(path.join(fx.mapsDir, 'static/css/main.abc.css.map')),
    );
    await stripSources(fx.dist, fx.mapsDir);
    // 第二轮先清空映射目录，上一轮的陈旧 chunk 映射不得残留。
    const { readdir } = await import('node:fs/promises');
    assert.deepEqual((await readdir(path.join(fx.mapsDir, 'static/js'))).sort(), [
      'main.abc.js.map',
    ]);
    assert.deepEqual((await readdir(path.join(fx.mapsDir, 'static/css'))).sort(), [
      'main.abc.css.map',
    ]);
  });
});

test('mapPathFor：上线文件对应同名 .map，相对路径不变', () => {
  assert.equal(mapPathFor('static/js/main.abc.js'), 'static/js/main.abc.js.map');
  assert.equal(mapPathFor('static/css/main.abc.css'), 'static/css/main.abc.css.map');
});

test('landed：照外部映射查清每个上线文件带进的 src 源文件，未打包的只剩测试专用模块', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await stripSources(fx.dist, fx.mapsDir);
    const srcDir = path.join(root, 'src');
    await mkdir(path.join(srcDir, 'lib'), { recursive: true });
    await mkdir(path.join(srcDir, 'pages'), { recursive: true });
    for (const file of [
      'lib/clock.js',
      'pages/NoticePanel.js',
      'index.css',
      'lib/format.js',
    ]) {
      await writeFile(path.join(srcDir, file), '// src\n');
    }
    const report = await landed(fx.dist, fx.mapsDir, srcDir);
    assert.deepEqual(report.unmapped, []);
    assert.deepEqual(report.notShipped, ['src/lib/format.js']);
    assert.deepEqual(report.deployed, [fx.mainCss, fx.chunkJs, fx.mainJs]);
  });
});

test('landed：哪个上线文件找不到映射就点名哪个，并以非零语义返回', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await stripSources(fx.dist, fx.mapsDir);
    const srcDir = path.join(root, 'src');
    await mkdir(path.join(srcDir, 'lib'), { recursive: true });
    await mkdir(path.join(srcDir, 'pages'), { recursive: true });
    for (const file of ['lib/clock.js', 'pages/NoticePanel.js', 'index.css']) {
      await writeFile(path.join(srcDir, file), '// src\n');
    }
    await rm(path.join(fx.mapsDir, 'static/js/0.def.chunk.js.map'));
    const report = await landed(fx.dist, fx.mapsDir, srcDir);
    assert.deepEqual(report.unmapped, ['static/js/0.def.chunk.js']);
    // main 入口和样式仍然查得清，不影响其他文件的统计；chunk 里的源文件只能落进未打包列表。
    assert.ok(report.notShipped.includes('src/pages/NoticePanel.js'));
    assert.ok(!report.notShipped.includes('src/lib/clock.js'));
  });
});

test('ship：清单和 build 实际文件对得上、且没有映射时通过；清单再列 .map 时报问题', async () => {
  await withRoot(async (root) => {
    const fx = await makeFixture(root);
    await stripSources(fx.dist, fx.mapsDir);
    const ok = await ship(fx.dist);
    assert.deepEqual(ok.missing, []);
    assert.deepEqual(ok.listedMaps, []);

    const manifestPath = path.join(fx.dist, 'asset-manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.files['leak.js.map'] = '/static/js/leak.js.map';
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
    const bad = await ship(fx.dist);
    assert.deepEqual(bad.listedMaps, ['static/js/leak.js.map']);
    assert.deepEqual(bad.missing, ['static/js/leak.js.map']);
  });
});
