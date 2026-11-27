# Gallery API

Cloudflare Worker 为私人图片发布工具提供三个能力：管理员登录、签发七牛云直传凭证、更新 GitHub 中的图片集清单。照片不会经过 Worker，因此不会占用 Worker 的请求体或中转流量。

## 1. 安装与本地测试

需要 Node.js 22.12 或更高版本（Wrangler 4.168 的运行要求）。本机已安装的便携版本位于 `D:\tools\node-v22.23.5-win-x64`；它不替换博客项目继续使用的 Node 20。

```powershell
cd apps/gallery-api
npm install
node scripts/hash-password.mjs
Copy-Item .dev.vars.example .dev.vars
```

把密码生成器输出的整行内容填入 `.dev.vars` 的 `ADMIN_PASSWORD_HASH`。再填写其他 Secret，并修改 `wrangler.jsonc` 中的公开配置：

- `QINIU_BUCKET`：七牛空间名。
- `QINIU_DOMAIN`：图片访问域名，必须含 `https://`。
- `QINIU_UPLOAD_URL`：空间对应的上传域名；华东通常可使用 `https://upload.qiniup.com`，以七牛文档为准。
- `GITHUB_OWNER` / `GITHUB_REPO`：图库数据所在仓库。
- `ADMIN_APP_ORIGIN`：应用 WebView 的来源；开发环境保留 `http://localhost:1420`，Windows/Android 安装程序保留 `http://tauri.localhost`，多个来源用英文逗号分隔。

本地启动：

```powershell
npm run dev
```

## 2. Cloudflare Secrets

不要把 `.dev.vars` 提交到 Git。在线环境逐个设置：

```powershell
npx wrangler secret put QINIU_ACCESS_KEY
npx wrangler secret put QINIU_SECRET_KEY
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put ADMIN_PASSWORD_HASH
npx wrangler secret put SESSION_SECRET
```

`SESSION_SECRET` 建议使用至少 32 字节的随机值。GitHub fine-grained token 只授权目标仓库的 `Contents: Read and write`。

## 3. 七牛空间设置

七牛云控制台需要为应用来源开启上传 CORS：允许 `GET` 和 `POST`，并加入 `http://localhost:1420`、`http://tauri.localhost`。七牛只接受 HTTP(S) 来源，不要填写 `tauri://localhost`。图片空间若使用临时测试域名，需要确认该域名支持 HTTPS 和公开读取。

## 4. 部署

```powershell
npm run deploy
```

部署后访问 `https://你的-worker.workers.dev/health`，应返回 `{ "ok": true }`。

完整的七牛云、GitHub、Cloudflare、管理员密码与客户端配置顺序见 [`docs/gallery-publisher-setup.md`](../../docs/gallery-publisher-setup.md)。
