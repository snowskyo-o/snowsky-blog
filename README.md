# Snowsky Blog

个人技术博客，计划用于技术文档、项目展示和学习笔记。

## 项目阶段

当前处于测试和开发阶段，暂不购买域名，也暂不引入服务器、数据库或后台管理系统。项目先使用 GitHub 保存源码，并验证 Hexo、主题和内容组织方式。

## 整体架构

项目采用静态站点架构：文章和页面内容以 Markdown 或静态数据文件保存，Hexo 在构建阶段将内容交给主题模板渲染，最终生成可以直接部署的 HTML、CSS、JavaScript 和图片文件。

```text
Markdown / YAML / JSON / 图片
		  |
		  v
	 Hexo + Node.js
		  |
		  v
	  当前主题模板
   Butterfly 或自制主题
		  |
		  v
	  public/ 静态文件
		  |
		  v
 GitHub Pages（后续部署）
		  |
		  v
	   用户浏览器
```

静态站点不需要运行后端程序。发布内容时，通过 Git 提交源文件，再执行 Hexo 构建生成静态文件。后续可以使用 GitHub Actions 自动完成构建和发布。

## 目标内容

- 技术文档：记录算法、工具、环境配置和问题解决过程。
- 项目展示：介绍项目背景、技术栈、个人职责、实现难点、效果和源码链接。
- 学习笔记：保存阶段性学习记录，并通过分类和标签组织。
- 个人简介：展示个人方向、技能、经历和外部链接。
- 图片集：保存项目截图、实验过程和演示图片。

## 计划页面

```text
/                         首页
/archives/                文章归档
/categories/              分类
/tags/                    标签
/about/                   个人简介
/projects/                项目列表
/gallery/                 图片集
/posts/<slug>/            文章详情
```

## 目录职责

Hexo 初始化后，目录职责计划如下：

```text
snowsky-blog/
├── _config.yml            # Hexo 全局配置
├── package.json            # Node.js 依赖和构建脚本
├── source/
│   ├── _posts/             # 技术文章和学习笔记
│   ├── about/              # 个人简介页面
│   ├── projects/           # 项目展示页面
│   ├── gallery/            # 图片集页面
│   └── img/
│       ├── site/           # 头像、网站图标和站点横幅
│       ├── backgrounds/    # 页面背景图
│       └── posts/          # 文章封面
├── themes/
│   ├── butterfly/          # Butterfly 方案，作为快速原型
│   └── portfolio/          # 自制主题方案，按需创建
├── scaffolds/              # 新文章、新项目的内容模板
├── scripts/                # 可选的 Hexo 扩展脚本
└── public/                 # Hexo 生成的部署产物，不提交源码仓库
```

## 内容与媒体策略

- 文章使用 Markdown 管理，Front Matter 保存标题、日期、分类、标签和封面等元数据。
- 项目展示优先使用 Markdown；结构化项目卡片可以使用 YAML 或 JSON 数据文件。
- 图片按用途放在 `source/img/site/`、`source/img/backgrounds/` 或 `source/img/posts/`，并统一压缩为 WebP、AVIF 或合理大小的 PNG/JPEG。
- 暂不保存用户上传内容、密码、私密文件或实时数据。
- 当图片规模明显增大时，再评估对象存储和 CDN，不提前引入数据库。

## 后续可选功能：七牛云图床

- 已预留使用七牛云对象存储作为博客图床的后续方案，可用于存放文章配图、项目截图和图片集资源。
- 当前开发和测试阶段不接入七牛云，不增加上传接口、后台或数据库；图片仍优先管理在 `source/img/`。
- 图片规模、访问量或主题迁移成本提高后，再评估接入七牛云及 CDN，替换或迁移现有图片链接。
- 七牛云密钥、访问域名等配置信息不写入源码仓库，接入时使用环境变量或仓库提供的安全配置方式管理。

## 主题对比

测试阶段保留两种实现方向：

### Butterfly 微调

使用成熟的 Hexo 主题，先验证文章、分类、标签、目录、图片和移动端体验，再通过主题配置和自定义 CSS 调整界面。

- 优点：功能完整，开发和上线快。
- 缺点：深度定制受主题结构影响，升级时需要关注覆盖内容。

### 自制主题

使用 Hexo 负责内容生成，页面模板、CSS 和交互由项目自行编写。

- 优点：界面自由度高，能更直接展示 HTML、CSS 和前端设计能力。
- 缺点：需要自行实现响应式布局、文章页、项目卡片、相册、搜索和错误页等基础能力。

两种主题使用同一批文章、项目数据和图片进行对比，最终根据开发成本、阅读体验、移动端适配、性能和维护难度选择一个作为正式主题。

## 写作与本地预览

在项目根目录运行以下命令新建文章：

```powershell
npx hexo new post "文章标题"
```

Hexo 会在 `source/_posts/` 中创建 Markdown 文件，可以直接用 IDE 打开并编辑。启动本地预览：

```powershell
npm run server
```

## 构建与部署边界

首次使用时安装依赖：

```powershell
npm install
```

生成静态文件：

```powershell
npx hexo generate
```

构建结果位于 `public/`。测试阶段使用 GitHub 保存和协作；后续正式部署可以选择 GitHub Pages。部署平台只需要执行 Hexo 构建命令，并发布 `public/` 目录。

当前不包含：

- 自定义域名和 DNS 配置
- 独立服务器和 Nginx
- 数据库和用户系统
- 后台编辑器和文件上传接口
- 实时评论、点赞、收藏和阅读量

这些功能只有在静态架构无法满足实际需求时再单独引入。

## 测试阶段目标

1. 初始化 Hexo 项目并确保本地可以启动和构建。
2. 使用同一份内容分别验证 Butterfly 微调和自制主题。
3. 完成首页、文章页、项目页、个人简介页和图片集的基础版本。
4. 检查桌面端、移动端、图片加载、文章链接和构建产物。
5. 根据对比结果确定最终主题，再配置 GitHub Pages 自动部署。

## 字体与文章封面

字体优先在 [_config.butterfly.yml](/D:/Git%20project/snowsky-blog/_config.butterfly.yml) 中的 `font` 和 `blog_title_font` 配置。全站中文回退字体可以继续在 [source/css/custom.css](/D:/Git%20project/snowsky-blog/source/css/custom.css) 中调整。

字体名称可以自由填写，但字体必须满足以下条件之一：

- Windows、macOS 或移动设备已经预装该字体。
- 字体文件放入站点并通过 CSS `@font-face` 声明。
- 字体通过可靠的 CDN 引入。

推荐使用：

- 正文：系统字体、PingFang SC、Microsoft YaHei、HarmonyOS Sans SC、Noto Sans SC。
- 标题：LXGW WenKai、Source Han Sans、Microsoft YaHei。
- 英文代码：JetBrains Mono、Cascadia Code、Consolas。

每篇文章单独使用的封面放入 `source/img/posts/`，例如：

```text
source/img/posts/cs144-lec01.jpg
```

然后在文章 Front Matter 中设置：

```yaml
cover: /img/posts/cs144-lec01.jpg
```

未设置封面时，会使用 `images.yml` 中 `default_post_cover` 指定的默认图片。

## 集中图片配置

站点图片、顶部横幅、固定背景和默认文章封面统一在 [images.yml](/D:/Git%20project/snowsky-blog/images.yml) 配置：

```yaml
site_image: /img/site/avatar.jpg
banner: false
web_background: /img/backgrounds/秒速5厘米.jpg
default_post_cover: /img/backgrounds/秒速5厘米.jpg
```

只需替换这些路径，Hexo 构建时会由 [scripts/sync-images.js](/D:/Git%20project/snowsky-blog/scripts/sync-images.js) 同步到 Butterfly。

- `site_image` 同时用于作者头像和网站 favicon，不需要分别配置。
- 头像和 favicon 放在 `source/img/site/`。设置 `banner: false` 后，顶部会显示固定页面背景，不使用单独的横幅图。
- `web_background: false` 表示不启用固定背景；将其设置为 `/img/backgrounds/文件名.jpg` 可启用 `source/img/backgrounds/` 中的图片。
- 每篇文章的封面放在 `source/img/posts/`，并在文章 Front Matter 中使用 `/img/posts/文件名.jpg`。
- 默认封面只影响未在文章 Front Matter 中设置 `cover` 的文章。

## 图片集与本地批量导入

图片集使用瀑布流显示不同宽高比的图片，按批次共享时间、描述和标签，并按年份、月份分组。标签可以用于筛选；图片本身保留原始比例，点击后可在大图预览中浏览。

1. 将同一批要发布的图片放在一个本地文件夹中。
2. 运行以下命令，并按提示填写本批共享的描述和标签：

   ```powershell
   npm run gallery:import -- "D:\Pictures\Gallery batch"
   ```

3. 导入程序会以运行时的本地时间记录批次，并将图片复制到 `source/img/gallery/年/月/批次时间/`，同时更新 `source/gallery/gallery-data.json`。原文件夹中的文件不会被移动或删除。
4. 运行 `npm run build` 检查页面，然后提交并部署改动。不要把不适合公开的图片导入公开仓库。

只支持直接放在所选文件夹中的 JPG、PNG、WebP、GIF 和 AVIF 文件，不会递归扫描子文件夹。描述可留空；标签使用英文逗号或中文逗号分隔。每次命令对应一个批次，因此该批中的图片共享同一时间、描述和标签。

目前图片由 Hexo 一起发布到 GitHub Pages，不需要七牛密钥或后端。后续绑定正式的 HTTPS 图片域名后，可以再把图片地址迁移到七牛；不要把七牛密钥放进前端或公开仓库。

## 图片发布工具（开发中）

仓库已加入 `apps/gallery-admin` 和 `apps/gallery-api`：前者是使用 Tauri 打包的私人图片发布程序，可生成 Windows EXE 和 Android APK；后者是部署在 Cloudflare Workers 的私人管理接口。公开博客不包含上传入口。照片由应用直传七牛云，Worker 不转发图片文件；发布完成后 Worker 更新本仓库的 `source/gallery/gallery-data.json`，由现有部署流程刷新博客。

- 管理端说明：[`apps/gallery-admin/README.md`](apps/gallery-admin/README.md)
- Worker 说明：[`apps/gallery-api/README.md`](apps/gallery-api/README.md)
- 完整账号、密码、云服务参数及 Android 签名配置：[`docs/gallery-publisher-setup.md`](docs/gallery-publisher-setup.md)
