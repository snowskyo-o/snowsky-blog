# 项目架构

## 当前目标

Snowsky Blog 是静态个人博客。主要目标是展示技术文档、项目成果、学习笔记、个人简介和图片集，不引入业务后端、数据库或后台编辑系统。

## 技术选型

- 内容与构建：Hexo 7、Node.js、Markdown。
- 模板与主题：Butterfly 作为首轮主题；官方 Landscape 作为对比基线。
- 内容托管：GitHub 仓库保存源码。
- 部署：当前测试阶段不部署；正式阶段计划使用 GitHub Pages，并由 GitHub Actions 执行构建。
- 可选媒体存储：图片规模增大后评估七牛云对象存储和 CDN。

项目借鉴 Hexo 官方初始化骨架，并保留 Hexo 自带的 `scaffolds/`、`source/`、`themes/` 和根配置约定，降低迁移和维护成本。主题方案以 Butterfly 官方包为快速原型，以后可继续保留自制主题作为差异化方案。

## 目录职责

```text
snowsky-blog/
├── _config.yml            # Hexo 全局站点配置
├── _config.landscape.yml  # Landscape 对比主题配置
├── package.json           # Node.js 依赖与命令
├── package-lock.json      # npm 锁定依赖版本
├── scaffolds/             # 新文章、页面和草稿模板
├── source/
│   ├── _posts/            # 技术文章和学习笔记
│   ├── about/             # 个人简介页面
│   ├── projects/          # 项目展示页面
│   └── gallery/           # 图片集页面
├── themes/
│   └── landscape/         # 默认主题对比基线
├── public/                # 构建产物，不提交仓库
├── ARCHITECTURE.md        # 架构说明
└── README.md              # 项目目标、阶段和运行说明
```

## 内容数据流

```text
Markdown 页面与文章
        |
        v
Front Matter 元数据
        |
        v
Hexo 内容解析与主题渲染
        |
        v
public/ 静态文件
        |
        v
GitHub Pages
        |
        v
浏览器
```

## 主题对比规则

- Butterfly：优先验证成熟功能、移动端体验、图片展示和上线速度。
- 自制主题：保留为后续方案，用于展示完整的页面结构、响应式布局和交互设计能力。
- 默认 Landscape：仅作为 Hexo 官方基线与主题切换参考，不作为最终长期方案。

最终主题根据开发成本、阅读体验、移动端适配、构建性能、维护成本和自定义需求确定。

## 媒体策略

初期将少量图片放在 `source/` 下并压缩为 WebP、AVIF 或合理尺寸的 PNG/JPEG。图片规模、加载成本或跨平台引用需求明显增大后，再评估七牛云对象存储和 CDN。

七牛云密钥、访问域名等配置不得提交到仓库。接入时应使用环境变量或部署平台密钥，并在构建或发布脚本中统一处理图片链接。
