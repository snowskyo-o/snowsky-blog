# Snowsky 图片发布应用

这是独立于公开博客的私人管理程序。公开 Hexo 博客不包含登录、选图或上传界面；本目录中的前端只会被打包进 Tauri 安装程序。

同一套界面生成：

- Windows：NSIS `.exe` 安装包。
- Android：`.apk` 安装包。

应用登录 Cloudflare Worker，照片由设备直传七牛云，Worker 最后更新 GitHub 中的图片集清单。

## 开发环境

Windows 桌面构建需要：

- Node.js 与 npm
- Visual Studio 2022 C++ 桌面开发组件
- Rust stable（通过 rustup 安装）
- Microsoft Edge WebView2

Android 构建还需要：

- Android SDK Command-line Tools、Platform Tools、Build Tools 与 NDK（不强制安装 Android Studio）
- `ANDROID_HOME` 和 `NDK_HOME` 环境变量
- Rust Android targets（Tauri 初始化时会检查）

本机的大型工具已安装到 D 盘：

- Rust：`D:\DevTools\Rust`
- Android SDK/NDK：`D:\DevTools\Android\Sdk`
- Gradle 缓存：`D:\DevTools\Gradle`

## 本地开发

安装依赖：

```powershell
cd apps/gallery-admin
npm install
```

启动 Windows 应用调试：

```powershell
npm run tauri:dev
```

`npm run dev` 只用于开发期间检查界面，不是公开部署入口。

## Windows 安装包

```powershell
npm run tauri:build
```

安装包生成在 `src-tauri/target/release/bundle/`。未进行代码签名的安装包只适合自己使用，Windows 可能显示“未知发布者”。

## 修改名称与图标

应用名称、窗口标题和简介集中在 `branding.json`。修改后运行：

```powershell
npm run branding:apply
```

若同时替换了 `icon.svg`，运行下面的命令生成 Windows、Android 等平台所需的全部尺寸：

```powershell
npm run branding:apply:icons
```

包名 `com.snowsky.gallery` 不属于外观配置。正式安装 Android 版本后不要随意修改包名，否则系统会将它视为另一个应用。

## Android APK

首次初始化：

```powershell
npm run android:init
```

连接手机调试：

```powershell
npm run android:dev
```

生成 APK：

```powershell
npm run android:build
```

没有配置发布密钥时，上述命令生成的是未签名 release APK。要生成体积较小、可直接安装到常见 64 位手机的测试版：

```powershell
npm run android:build:test
```

正式 APK 必须先创建并配置自己的 Android 签名密钥，详见仓库根目录的 [`docs/gallery-publisher-setup.md`](../../docs/gallery-publisher-setup.md)。密钥丢失后，已安装的应用将无法通过同包名的新版本直接升级。

## 发布新版本

先统一修改前端、Tauri 和 Rust 的版本号：

```powershell
npm run version:set -- 0.2.0
```

提交代码后创建并推送同版本标签：

```powershell
git tag gallery-v0.2.0
git push origin gallery-v0.2.0
```

推送前可在本机先执行同一套校验：

```powershell
npm run release:validate -- gallery-v0.2.0
```

GitHub Actions 会自动生成 Windows 安装包、Windows 更新签名和 Android ARM64 APK，并上传到同一个 GitHub Release。Windows 应用可静默下载并安装更新；Android 会打开系统下载/安装界面，由用户确认安装。

## 数据与安全

- 七牛 AK/SK、GitHub Token、密码哈希只保存在 Cloudflare Worker Secrets。
- 安装包中只包含 Worker 地址，不包含云服务密钥。
- 未发布草稿和待上传照片保存在应用本机的 IndexedDB。
- 当前登录令牌在应用关闭后清除，下一次打开需要重新登录；后续可以加入系统安全存储和“保持登录”。
