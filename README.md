# 拾页

一个 Hexo + Butterfly 的个人博客，部署在 GitHub Pages。

写文章 = 在 `source/_posts/` 里加一个 Markdown 文件，推到 GitHub 自动发布。没有数据库，没有后台，所有内容都在你自己的仓库里。

## 本地预览

需要 Node.js 20.19 或更高版本。

```bash
npm install
npm run dev
```

打开 <http://localhost:4000>。

> Windows PowerShell 如果报 `npm.ps1 无法加载`，把命令换成 `npm.cmd install`、`npm.cmd run dev`，
> 或者执行一次 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`。

## 写一篇

```bash
npx hexo new "读一篇论文"
```

会在 `source/_posts/` 生成 `2026-12-07-读一篇论文.md`，以及一个同名文件夹用来放图片。文件开头长这样：

```yaml
---
title: 读一篇论文
date: 2026-12-07 10:00:00
tags:
  - 论文笔记
categories:
  - 研究
description: 列表页显示的一句话摘要
cover: /img/cover-1.svg
---
```

正文就是普通 Markdown。想手动截断列表页的摘要，在正文里加一行 `<!-- more -->`。

图片放进同名文件夹，正文里直接写：

```markdown
![](figure-1.png)
```

## 发布

1. 在 GitHub 新建仓库，名字用 `<用户名>.github.io`，选公开仓库。
2. 在本地把整个文件夹推上去：

```bash
git init
git add .
git commit -m "init"
git branch -M main
git remote add origin https://github.com/<用户名>/<用户名>.github.io.git
git push -u origin main
```

3. 打开仓库 Settings → Pages → Source，选 **Deploy from a branch**，分支 `gh-pages`，目录 `/ (root)`。
   第一次要等 Actions 跑完（约一分钟），`gh-pages` 分支才会出现。
4. 访问 `https://<用户名>.github.io`。

之后每次 `git push`，Actions 都会重新构建并发布，不需要本地装 Hexo。

> 仓库如果叫 `blog` 而不是 `<用户名>.github.io`，地址会变成 `https://<用户名>.github.io/blog/`，
> 这时必须同时改 `_config.yml`：
>
> ```yaml
> url: https://<用户名>.github.io/blog
> root: /blog/
> ```
>
> 否则 CSS、图片和文章链接都会 404。

还没装 git 的话，先装 [Git for Windows](https://git-scm.com/download/win)，或者用 GitHub Desktop 发布。

## 先改这些

| 位置 | 改什么 |
| --- | --- |
| `_config.yml` | `title`、`subtitle`、`author`、`url` |
| `_config.butterfly.yml` | 头像、社交链接、公告、主题色 |
| `source/about/index.md` | 关于页 |
| `source/img/` | 换成自己的头像和封面，覆盖同名文件即可 |

示例文章 `hello-world.md` 和 `how-i-read-papers.md` 可以直接删。

## 开评论

默认关闭。用 giscus，基于 GitHub Discussions，免费、无广告：

1. 仓库 Settings → General → Features，勾选 **Discussions**。
2. 安装 giscus App：<https://github.com/apps/giscus>
3. 打开 <https://giscus.app/zh-CN>，填入仓库名，拿到 `repo`、`repo_id`、`category_id`。
4. 填进 `_config.butterfly.yml`：

```yaml
comments:
  use: Giscus

giscus:
  repo: 用户名/仓库名
  repo_id: R_xxxx
  category_id: DIC_xxxx
```

5. push。

## 单人写作后台

线上地址：<https://augustremilia.github.io/admin/>

只有 `AugustRemilia` 这个 GitHub 账号有仓库写权限，所以只有本人能发布；其他人打开页面也登录不了。

首次使用：

1. 打开 `/admin/`，点「使用访问令牌登录」
2. 按弹窗里的链接去 GitHub 生成 fine-grained token
   - 只勾选 `AugustRemilia.github.io` 这一个仓库
   - 权限只给 **Contents: Read and write**
3. 把 token 粘贴回来登录

token 只存在浏览器的 localStorage 里，换设备或清缓存要重新登录。之后新建、编辑、传图都在这个后台里完成，点发布就会提交到 `main`，一分钟左右上线。

正文是所见即所得编辑器（Quill），支持字体、字号、加粗、下划线、颜色、列表、引用、代码块、链接和图片。内容以 HTML 存进 `.md` 文件的正文部分，Hexo 会原样输出；以前的 Markdown 文章第一次打开时会被转换成 HTML，所以再保存后就不再是 Markdown 了。

分类和标签可以从已有项里直接选（带文章数），也可以输入新值回车创建；日期下面会显示这篇会归到哪个月份的归档。

`/admin/` 加了 `noindex` 和 `robots.txt`，不会被搜索引擎收录。

## 目录结构

```
source/
  _posts/              文章
  admin/               写作后台（单页编辑器，约 80KB）
  about/               关于页
  tags/ categories/    标签页、分类页
  img/                 头像、封面、favicon
  img/uploads/         后台上传的图片
  vendor/              本地化的 Font Awesome（别删）
_config.yml            站点配置
_config.butterfly.yml  主题配置
.github/workflows/     自动部署
```

## 几个说明

- 图标字体是本地文件，不经过 jsDelivr，不会因为 CDN 被墙而丢图标。唯一的第三方请求是 busuanzi 访问统计，介意的话把 `_config.butterfly.yml` 里的 `busuanzi` 三项改成 `false`。
- 首页封面高度在 `_config.butterfly.yml` 的 `inject.head` 里，改 `height:64vh` 就行。
- 公式暂时没开。论文笔记要写 LaTeX 的话说一声，需要换 Markdown 渲染器再加 KaTeX。
