#!/usr/bin/env node
// 构建后处理：让 build/ 可以原样同步到站点根目录，而不把源码带出去。
//
//   node scripts/strip-sources.mjs [--dist <目录>] [--maps <目录>]
//
// react-scripts build 会：
//   1. 在 static/js、static/css 下生成 .map（sourcesContent 里带着 src 源码原文和注释）；
//   2. 在每个 .js/.css 末尾写 sourceMappingURL 指向同名 .map；
//   3. 把 .map 登记进 asset-manifest.json。
//
// 这里做三件事，并在做完之后逐项自查，有一条不满足就抛错让构建失败：
//   - 把所有 .map 原样搬到 <dist> 之外的 <maps> 目录（默认与 build 同级的 sourcemaps/），
//     保留相对路径，scripts/landed.mjs 按同样的约定找到它们做上线完整性核对；
//   - 删掉每个脚本和样式里的 sourceMappingURL 引用（行注释、块注释、data: 内嵌都算）；
//   - 重写 asset-manifest.json，files 和 entrypoints 里都不再出现 .map。
//
// 处理结果保证：build/ 里没有任何 .map；任何文件里都读不到 sourceMappingURL；
// 清单不再列映射。源码映射只留在站点之外的 sourcemaps/，不会被同步出去。
import { access, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function argValue(argv, name, fallback) {
  const at = argv.indexOf(name);
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
}

async function walk(dir) {
  const out = [];
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return out;
    throw error;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

// 跨设备时 rename 会报 EXDEV，退回复制后删除。
async function moveFile(from, to) {
  await mkdir(path.dirname(to), { recursive: true });
  try {
    await rename(from, to);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await writeFile(to, await readFile(from));
    await rm(from, { force: true });
  }
}

// 删掉 sourceMappingURL 引用：
//   JS 里是行注释 //# sourceMappingURL=... 或 //@ ...
//   CSS 里是块注释 /*# sourceMappingURL=...*/ 或 /*@ ...*/
//   也可能被内嵌成 data:application/json;base64,...
const JS_MAPPING_LINE = /^[ \t]*\/\/[#@][ \t]*sourceMappingURL=[^\r\n]*\r?\n?/gm;
const CSS_MAPPING_BLOCK = /\/\*[#@][ \t]*sourceMappingURL=[^*]*\*\/\s?/g;
const MAPPING_TOKEN = /[#@][ \t]*sourceMappingURL=/;

function stripMapping(code, file) {
  if (file.endsWith('.css')) return code.replace(CSS_MAPPING_BLOCK, '');
  return code.replace(JS_MAPPING_LINE, '');
}

function stripManifest(manifest) {
  const files = {};
  for (const [key, url] of Object.entries(manifest.files || {})) {
    if (typeof url === 'string' && url.split('?')[0].endsWith('.map')) continue;
    if (key.split('?')[0].endsWith('.map')) continue;
    files[key] = url;
  }
  const entrypoints = (manifest.entrypoints || []).filter(
    (url) => typeof url === 'string' && !url.split('?')[0].endsWith('.map'),
  );
  return { ...manifest, files, entrypoints };
}

export async function stripSources(dist, mapsDir) {
  const relativeMaps = path.relative(path.resolve(dist), path.resolve(mapsDir));
  if (!relativeMaps || relativeMaps === '' || (!relativeMaps.startsWith('..') && !path.isAbsolute(relativeMaps))) {
    throw new Error(`映射目录 ${mapsDir} 必须在发布目录 ${dist} 之外，否则会被一起同步到站点`);
  }

  await rm(mapsDir, { recursive: true, force: true });
  await mkdir(mapsDir, { recursive: true });

  const movedMaps = [];
  const strippedBundles = [];
  const allFiles = await walk(dist);

  // 1. 先把 .map 搬走，避免后续重写清单时它们还在发布目录里。
  for (const full of allFiles) {
    const file = path.relative(dist, full).split(path.sep).join('/');
    if (!file.endsWith('.map')) continue;
    await moveFile(full, path.join(mapsDir, file));
    movedMaps.push(file);
  }

  // 2. 清除每个脚本和样式里的 sourceMappingURL 引用。
  for (const full of allFiles) {
    const file = path.relative(dist, full).split(path.sep).join('/');
    if (!/\.(js|css)$/.test(file)) continue;
    const before = await readFile(full, 'utf8');
    const after = stripMapping(before, file);
    if (after !== before) {
      await writeFile(full, after);
      strippedBundles.push(file);
    }
  }

  // 3. 重写发布清单，不再登记 .map。
  const manifestPath = path.join(dist, 'asset-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const cleanManifest = stripManifest(manifest);
  await writeFile(manifestPath, `${JSON.stringify(cleanManifest, null, 2)}\n`);

  // 自查：任何一条不满足都让构建失败，不能带着源码发布。
  const remaining = (await walk(dist)).map((full) => path.relative(dist, full).split(path.sep).join('/'));
  const leftoverMaps = remaining.filter((file) => file.endsWith('.map'));
  if (leftoverMaps.length) {
    throw new Error(`发布目录里仍有映射文件：${leftoverMaps.join(' ')}`);
  }
  const leakedRefs = [];
  for (const file of remaining) {
    if (/\.(js|css|html|json|txt)$/.test(file)) {
      const text = await readFile(path.join(dist, file), 'utf8');
      if (MAPPING_TOKEN.test(text) || /data:application\/json[^,]*;base64,/.test(text)) {
        leakedRefs.push(file);
      }
    }
  }
  if (leakedRefs.length) {
    throw new Error(`这些文件里还留着 sourceMappingURL 或内嵌映射：${leakedRefs.join(' ')}`);
  }
  const listedMaps = [
    ...Object.values(cleanManifest.files || {}),
    ...(cleanManifest.entrypoints || []),
  ].filter((url) => typeof url === 'string' && url.split('?')[0].endsWith('.map'));
  if (listedMaps.length) {
    throw new Error(`asset-manifest.json 仍登记着映射：${listedMaps.join(' ')}`);
  }

  // 搬走的映射要确实在映射目录里，landed 才查得出每个上线文件带进了哪些 src 源文件。
  const missingMaps = [];
  for (const file of movedMaps) {
    try {
      await access(path.join(mapsDir, file));
    } catch {
      missingMaps.push(file);
    }
  }
  if (missingMaps.length) {
    throw new Error(`映射搬走后找不到：${missingMaps.join(' ')}`);
  }

  return { dist, mapsDir, movedMaps: movedMaps.sort(), strippedBundles: strippedBundles.sort() };
}

async function main(argv) {
  const dist = path.resolve(argValue(argv, '--dist', 'build'));
  const mapsDir = path.resolve(argValue(argv, '--maps', 'sourcemaps'));
  const report = await stripSources(dist, mapsDir);
  console.log(`已把 ${report.movedMaps.length} 个映射移出 ${report.dist}，放到 ${report.mapsDir}`);
  for (const file of report.movedMaps) console.log(`  ${file}`);
  console.log(`清除了 ${report.strippedBundles.length} 个脚本/样式里的 sourceMappingURL`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
