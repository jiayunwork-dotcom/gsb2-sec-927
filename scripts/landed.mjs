#!/usr/bin/env node
// 上线完整性：列出 src/ 下没有进发布包的源文件。
//
//   npm run landed [-- --dist <目录>] [--json]
//
// 发布包里的每个脚本和样式（<dist>/static 下的 .js 和 .css）末尾都有一行 sourceMappingURL；
// 读它指向的那份映射，统计生成代码里至少有一段映射落在其中的 src 源文件。
// src 下没被任何上线文件带进去的源文件（只在测试里用到的模块、被摇树去掉的模块）列出来。
// 测试文件（*.test.js、*.test.mjs）不算源文件。
// 有上线文件查不出它带进了哪些 src 源文件时，以非零状态退出并列出这个文件。
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sourceMap from 'source-map';

const { SourceMapConsumer } = sourceMap;
const SRC_FILE = /\.(js|jsx|css)$/;
const TEST_FILE = /\.test\.(js|jsx|mjs)$/;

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

// 映射里的 sources 相对 src/ 写：应用自己的源文件是 lib/clock.js、pages/NoticePanel.js、index.css 这样，
// 依赖是 ../node_modules/...，打包器自己的运行时是 ../webpack/...。后两种不算 src 源文件。
export function srcPath(source) {
  const text = String(source).replace(/^\.\//, '');
  if (text.includes('node_modules/')) return null;
  if (/(?:^|\/)webpack\//.test(text)) return null;
  const match = /(?:^|\/)(src\/.+)$/.exec(text);
  if (match) return match[1];
  if (text.startsWith('../') || text.startsWith('/')) return null;
  return `src/${text}`;
}

function mapReference(code) {
  const refs = [...code.matchAll(/[#@] sourceMappingURL=([^\s'"*]+)/g)];
  return refs.length ? refs[refs.length - 1][1] : null;
}

async function loadMap(dist, file, code) {
  const ref = mapReference(code);
  if (!ref) return null;
  const inline = /^data:application\/json[^,]*?(;base64)?,(.*)$/s.exec(ref);
  if (inline) {
    return inline[1] ? Buffer.from(inline[2], 'base64').toString('utf8') : decodeURIComponent(inline[2]);
  }
  try {
    return await readFile(path.join(dist, path.dirname(file), ref), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function shippedSources(dist, file) {
  const code = await readFile(path.join(dist, file), 'utf8');
  const raw = await loadMap(dist, file, code);
  if (raw === null) return null;
  const used = new Set();
  await SourceMapConsumer.with(JSON.parse(raw), null, (consumer) => {
    consumer.eachMapping((mapping) => {
      const name = mapping.source && srcPath(mapping.source);
      if (name) used.add(name);
    });
  });
  return used;
}

export async function landed(dist, srcDir = 'src') {
  const srcFiles = (await walk(srcDir))
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => SRC_FILE.test(file) && !TEST_FILE.test(file))
    .sort();
  const deployed = (await walk(path.join(dist, 'static')))
    .map((file) => path.relative(dist, file).split(path.sep).join('/'))
    .filter((file) => /\.(js|css)$/.test(file))
    .sort();
  const shipped = new Set();
  const unmapped = [];
  for (const file of deployed) {
    const found = await shippedSources(dist, file);
    if (found === null) unmapped.push(file);
    else found.forEach((name) => shipped.add(name));
  }
  const notShipped = srcFiles.filter((file) => !shipped.has(file));
  return { dist, deployed, unmapped, notShipped };
}

function printText(report) {
  console.log(`上线文件 ${report.deployed.length} 个：${report.deployed.join(' ') || '无'}`);
  console.log(`没进发布包的 src 源文件 ${report.notShipped.length} 个：${report.notShipped.join(' ') || '无'}`);
  if (report.unmapped.length) {
    console.log(`查不出带进了哪些 src 源文件的上线文件 ${report.unmapped.length} 个：${report.unmapped.join(' ')}`);
  }
}

async function main(argv) {
  const dist = path.resolve(argValue(argv, '--dist', 'build'));
  const report = await landed(dist);
  if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else printText(report);
  if (report.unmapped.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
