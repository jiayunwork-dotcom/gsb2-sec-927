#!/usr/bin/env node
// 发布清单核对：读 build/asset-manifest.json，列出这次构建声明要发布到站点根目录的文件，
// 并核对 build/ 里这些文件都在。
//
//   npm run ship [-- --dist <目录>] [--json]
//
// 清单里的路径去掉开头的 / 之后就是 build/ 下的相对路径。清单列了、build/ 里却没有的文件记为问题，退出码 1。
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function argValue(argv, name, fallback) {
  const at = argv.indexOf(name);
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
}

function toRelative(url) {
  const text = decodeURIComponent(String(url).trim());
  const withoutHost = text.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  return withoutHost.replace(/^\/+/, '');
}

export function declaredFiles(manifest) {
  const listed = new Set();
  for (const url of Object.values(manifest.files || {})) {
    if (typeof url === 'string' && url.trim()) listed.add(toRelative(url));
  }
  for (const group of manifest.entrypoints || []) {
    for (const url of Array.isArray(group) ? group : [group]) {
      if (typeof url === 'string' && url.trim()) listed.add(toRelative(url));
    }
  }
  return [...listed].sort();
}

async function exists(file) {
  try {
    const info = await stat(file);
    return info.isFile();
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function ship(dist) {
  const manifest = JSON.parse(await readFile(path.join(dist, 'asset-manifest.json'), 'utf8'));
  const files = declaredFiles(manifest);
  const missing = [];
  for (const file of files) {
    if (!(await exists(path.join(dist, file)))) missing.push(file);
  }
  return { dist, files, missing };
}

function printText(report) {
  console.log(`发布清单 ${report.files.length} 个文件：`);
  for (const file of report.files) console.log(`  ${file}`);
  if (report.missing.length) {
    console.log(`清单列了、${report.dist} 里却没有：${report.missing.length} 个`);
    for (const file of report.missing) console.log(`  ${file}`);
  } else {
    console.log('清单里的文件都在');
  }
}

async function main(argv) {
  const dist = path.resolve(argValue(argv, '--dist', 'build'));
  const report = await ship(dist);
  if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else printText(report);
  if (report.missing.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
