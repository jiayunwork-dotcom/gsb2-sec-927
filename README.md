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

## 发布

`npm run build` 之后，把 `build/` 整个目录同步到站点根目录，社员手机从这里取页面。
同步前跑一次 `npm run ship` 核对发布清单。

## 发布清单核对

`build/asset-manifest.json` 记着这次构建声明要发布的文件。
`npm run ship` 把清单里的路径列出来（去掉开头的 `/` 就是 `build/` 下的相对路径），
并核对 `build/` 里这些文件都在。清单列了、`build/` 里却没有的文件记为问题，退出码为 1。

## 上线完整性

`npm run landed` 读发布包里每个脚本和样式末尾 `sourceMappingURL` 指向的映射，
统计生成代码里至少有一段映射落在其中的 `src` 源文件，
然后列出 `src` 下没被任何上线文件带进去的源文件（测试文件不算源文件）。
有上线文件查不出它带进了哪些 `src` 源文件时，以非零状态退出并列出这个文件。
