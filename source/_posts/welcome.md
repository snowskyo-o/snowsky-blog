---
title: 欢迎来到 Snowsky Blog
date: 2026-11-24
categories:
  - CG方向
tags:
  - CG方向
  - 学习笔记
description: Snowsky Blog 的项目入口与写作说明。
cover: /img/backgrounds/秒速5厘米.jpg
---
Snowsky Blog 是一个基于 Hexo 的静态个人博客，用于整理技术文档、项目展示和学习笔记。

## 本地预览

```powershell
npm install
npm run server
```

## 新建内容

```powershell
npx hexo new post "文章标题"
npx hexo new page about
```

## 构建发布

```powershell
npm run clean
npm run build
```

构建产物位于 `public/`，后续可通过 GitHub Actions 发布到 GitHub Pages。
