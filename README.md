# 月幕

<div align="center">
  <img src="public/logo.png" alt="月幕 Logo" width="120">
</div>

月幕是一个影视聚合站：多源聚合搜索、在线播放、收藏与观看历史。基于 [MoonTV](https://github.com/zzbpmf/MoonTV)（038f94f）二次开发，界面与播放体验按个人使用习惯深度定制。

## 现在的样子

- **首页贴墙**：9 个分类大贴（历史记录、热门电影、热门剧集、豆瓣 Top250、综艺、美剧、韩剧、日剧、日漫），海报高清无缝贴墙，可切换圆角风格
- **详情页**：剧照背景轮播、TMDB 演员真实照片、剧情简介、豆瓣评分、播放源横滑卡片（可播优先）
- **播放**：30 个内置资源站，自动检测每个源的可播性，能播的排前面、确认播不了的自动隐藏，当前源播不了会自动换源
- **竖屏播放器**：播放器在上、选项在下——剧集默认展开选集，电影默认展开换源；倍速、投屏、小窗、上一集/下一集齐全
- **历史记录**：独立页面汇总全部观看记录（带观看进度），点开即续播
- **PWA**：可添加到主屏幕，月亮胶片图标

## 部署

Cloudflare Pages（Next.js + @cloudflare/next-on-pages）：

```bash
pnpm install
pnpm run pages:build
# 将 .vercel/output/static 部署到 Pages 项目（direct upload）
```

环境变量：

- `PASSWORD`：站点访问密码
- `TMDB_API_KEY`：可选，用于详情页演员照片与剧照（TMDB 官网免费申请）

## 配置

`config.json` 的 `api_site` 内置 30 个资源站，可自行增删。

## 说明

- 基于 MoonTV 开源代码二次开发，仅供学习与个人使用
- 视频内容来自第三方资源站接口，本站不存储任何视频文件
