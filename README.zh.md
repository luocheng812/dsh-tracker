# 项目追踪（dsh-tracker）

中文文档入口：[README.md](./README.md)（中文主文档）；英文：[README.en.md](./README.en.md)。

本插件是标准 DSH bundle：Host 端 `index.js` → `dist/host/index.js`，浏览器端 `dist/client/index.js` 经 `window.__ModuleLoader__` 注册；`cordis.patch.yml` 插入插件行，`package.json#dsh` 声明 bundle patch 与 client 平台。安装、配置、能力与验证范围见 README.md 与 [docs/VERIFICATION.md](./docs/VERIFICATION.md)。
