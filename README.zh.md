# 项目追踪（dsh-tracker）

**中文主文档：[README.md](./README.md)**（本仓库 README.md 即中文版）；英文版：[README.en.md](./README.en.md)。

本文件是工程规范要求的中文入口，避免文档导航产生歧义。使用与配置、能力、开发命令与文档索引均以 README.md 为准；英文读者看 README.en.md，章节一一对应。

本插件是标准 DSH bundle：Host 端 `index.js` → `dist/host/index.js`，浏览器端 `dist/client/index.js` 经 `window.__ModuleLoader__` 注册；`cordis.patch.yml` 插入插件行，`package.json#dsh` 声明 bundle patch 与 client 平台。安装、配置、能力与验证范围见 README.md 与 [docs/VERIFICATION.md](./docs/VERIFICATION.md)。
