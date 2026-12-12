# 创客空间工具墙

创客空间的共享工具墙：社员在手机上查每件器材现在能不能借，值班的社工核对今天谁借过。
用 [Create React App](https://create-react-app.dev/)（`react-scripts` 5，底层 webpack 5）打包。

- 首页列出工具墙上的器材：没人借的在柜，借出去没到归还时刻的显示已借出，过了归还时刻的显示逾期未还；
- 「借用须知」面板点了才加载（`src/pages/NoticePanel.js`，按需加载），里面列出今天借过器材的人。

## 命令

| 命令 | 用途 |
| --- | --- |
| `npm start` | 本地开发服务器（默认 http://localhost:3000），改了源码自动刷新 |
| `npm run build` | 生产构建，产物在 `build/` |
| `npm run ship` | 发布清单核对，见下文 |
| `npm run landed` | 上线完整性，见下文 |
| `npm test` | 单元测试（`node --test`，跑 `test/` 下的用例） |

`ship` 和 `landed` 默认读 `build/`，都可以加 `--dist <目录>`；都可以加 `--json` 输出 JSON。
`landed` 还可以加 `--maps <目录>` 指定映射目录，默认是与 `build/` 同级的 `sourcemaps/`。

## 发布

`npm run build` 之后，把 `build/` 整个目录同步到站点根目录，社员手机从这里取页面。
同步前跑一次 `npm run ship` 核对发布清单。

构建会自动做源码剥离：`react-scripts` 原本生成的 `.map`（`sourcesContent` 里带着
`src/` 源码原文和注释）不会留在 `build/` 里，而是原样搬到与 `build/` 同级的
`sourcemaps/` 目录（相对路径不变）；每个脚本和样式末尾的 `sourceMappingURL` 引用会被删掉，
`asset-manifest.json` 里的映射登记也会移除。因此 `build/` 可以原样同步：里面没有 `.map`，
任何文件里都读不到 `sourceMappingURL`，也读不到 `src/` 下带注释的源码原文。
`sourcemaps/` 不进发布目录，只留给本地的上线完整性核对，别同步到站点。
剥离后若仍有残留，构建步骤会直接失败，不会产出能带着源码发出去的包。

## 发布清单核对

`build/asset-manifest.json` 记着这次构建声明要发布的文件。
`npm run ship` 把清单里的路径列出来（去掉开头的 `/` 就是 `build/` 下的相对路径），
并核对 `build/` 里这些文件都在。清单列了、`build/` 里却没有的文件记为问题，退出码为 1；
清单里若又出现 `.map` 映射，同样记为问题并以退出码 1 失败。

## 上线完整性

`npm run landed` 为发布包里每个脚本和样式（`<dist>/static` 下的 `.js` 和 `.css`）
到 `sourcemaps/`（可用 `--maps <目录>` 改）里找同名 `.map`——
构建剥离时约定映射相对路径不变，例如 `static/js/main.abc.js` 对应
`sourcemaps/static/js/main.abc.js.map`。读映射，统计生成代码里至少有一段映射落在其中的
`src` 源文件，然后列出 `src` 下没被任何上线文件带进去的源文件（测试文件不算源文件）。
有上线文件找不到映射、查不出它带进了哪些 `src` 源文件时，以非零状态退出并列出这个文件。
