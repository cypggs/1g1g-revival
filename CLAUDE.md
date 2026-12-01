# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目本质

复活亦歌（1g1g.com，2007-2012 极简在线音乐平台）。核心原则（不可违背）：
- **音乐真实可播放优先于数量**：网易云免费源经三条件校验（`url && size && !freeTrialInfo`），VIP/版权歌曲绝不入匿名推荐池。
- **不允许用 Mock 数据伪装功能**；交互逻辑还原原版亦歌优先于自行创新。
- 技术决策与合规边界记录在 `docs/DECISIONS.md`（D1–D6），重大改动先读它。

## 常用命令

```bash
npm install
npm run build        # vite build → web/dist（服务端静态托管它）
npm start            # 生产模式，http://localhost:3000
npm run dev          # 开发模式：前端 5173 热更新，API 代理到 3000
cd web && npx tsc --noEmit   # 仅有的类型检查（仓库无 test/lint）
```

需要 Node ≥ 24（`node:sqlite` 内置模块）。无测试框架、无 linter。

## 架构大图

```
web/     Vite + React 18 + TS + Zustand
  stores/        playerStore（播放队列）、appStore（用户/主题/弹窗）、toastStore（轻通知）
  hooks/useAudioEngine.ts   唯一全局 HTMLAudioElement ↔ 队列引擎的桥
server/  零依赖 Node http（无框架），ESM，index.mjs 是入口网关
  netease.mjs    网易云双通道客户端（公开 GET + EAPI 加密通道）
  n163auth.mjs   扫码/短信登录、Cookie 存取、资料拉取
  provider.mjs   搜索/可播放校验/歌词/评论/榜单（透传 session）
  radio.mjs      验证过的候选池；recommend.mjs 行为信号推荐
  db.mjs         node:sqlite，PRAGMA table_info 检测 + ALTER TABLE 做迁移
  routes.mjs     全部 /api/* 路由
```

跨端关键约定：
- `playerStore.songs[0]` 永远是「当前播放」——列表推进、锁定轮底、插第二位都是围绕这个约定。
- 前端只调 `/api/*`，绝不出现网易云域名；流地址由服务端 `/api/stream` 代理（防盗链时效，前端不持有 URL）。
- 匿名用户用 `X-Device-Id` 头（localStorage 生成）标识，登录用户用 HttpOnly Cookie 会话；收藏/绑定等按此隔离。
- 调试钩子 `window.__1g1g = { usePlayer, useApp, controls, notify }`，配合 ego-browser 做 QA。

## 网易云对接的坑（已踩过，勿再犯）

这些细节在 `server/netease.mjs` / `n163auth.mjs`，参考实现是 sogud/mygo-music-netease（不是 mygo-web-cloudmusic）：

- **EAPI 请求必须把整个 header 对象（osver/appver/deviceId/channel 等十几字段）当 Cookie 发送**（官方 PC 客户端惯例），只发 MUSIC_U/__csrf/NMTID 会触发"设备环境异常"风控拦截登录。
- HTTP UA 必须与 Windows 桌面 EAPI header 配套（`NeteaseMusicDesktop/3.1.17.204416` UA），混用 iPhone UA 会触发 -460。
- 扫码链路：`eapi /api/login/qrcode/unikey {type:3}` → QR 内容 `https://music.163.com/login?codekey=<unikey>` → 轮询 `eapi /api/login/qrcode/client/login`（801 等待 / 802 待确认 / 803 成功 / 800 过期）。`/api/login/qrcode/check` 和 `/login/qr/create` 已死。整个流程要串同一套访客 Cookie（NMTID）。
- 取资料用 `/api/nuser/account/get`（`/api/user/account` 已死）。
- 本项目 `get()` 返回响应 body 本身，`eapiPost()` 返回 `{data, setCookies}`——别搞混。
- `MUSIC_U` 是凭证：只存服务端 `netease_auth` 表，绝不下发前端；`source_cache` 按 `auth_tag`（free/vip）隔离，VIP 流地址不得泄漏给匿名会话。

## 数据与部署

- SQLite 在 `DATA_DIR`（默认 `./data`，已 gitignore，含真实用户数据，**永不提交**）。
- 生产：VPS `ubuntu@18.188.168.13` 的 `/opt/1g1g`（GitHub clone + Docker），nginx 反代 https://1g1g.cypggs.com。更新流程：`git pull → docker builder prune -af → docker build → rm -f 1g1g → run`。
- VPS 根盘仅 ~7GB，构建前必须 `docker builder prune -af`；Dockerfile 运行阶段需要 `npm ci --omit=dev`（qrcode 是运行时依赖）。
