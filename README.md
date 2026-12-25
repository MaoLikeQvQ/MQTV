<h1 align="center">MQTV</h1>

<p align="center">
  <strong>基于 <a href="https://github.com/LibreSpark/LibreTV">LibreTV</a> 二次开发的开源自托管影视站</strong><br />
  多源搜索 · 在线点播 · 直播 · 下载 · 独立后台
</p>

<p align="center">
  <a href="#快速部署">快速部署</a> ·
  <a href="#添加第一个数据源">配置数据源</a> ·
  <a href="#功能一览">功能</a> ·
  <a href="#文档">文档</a> ·
  <a href="https://github.com/MaoLikeQvQ/MQTV-Desktop">桌面端</a>
</p>

> **免责声明**
>
> MQTV 提供搜索、播放和下载工具。仓库和镜像不附带影视资源或私人订阅。请仅接入、播放和下载你有权使用的内容，遵守所在地法律法规和来源服务的使用条款。

![MQTV 深色首页，左侧按频道浏览，顶部搜索，右侧展示推荐影片](docs/screenshots/mqtv-home-dark.png)

<details>
<summary>查看更多界面 · 浅色首页、直播和手机端</summary>

### 浅色首页

![浅色主题下的推荐频道与影片卡片](docs/screenshots/mqtv-home-light.png)

### 直播

![直播播放器、节目单与频道列表](docs/screenshots/mqtv-live.png)

### 手机端

<p align="center">
  <img src="docs/screenshots/mqtv-home-mobile.png" alt="手机端首页" width="42%" />
  <img src="docs/screenshots/mqtv-live-mobile.png" alt="手机端直播频道抽屉" width="42%" />
</p>

截图展示的是已配置数据源的站点。影片、频道和节目单取决于你接入的服务。

</details>

## 快速部署

准备好 Git、Bash、Docker Engine 和支持 `--wait-timeout` 的 Docker Compose v2。首次构建需能访问 GitHub 容器镜像仓库（GHCR），以获取 drpy 引擎文件。

```bash
git clone https://github.com/MaoLikeQvQ/MQTV.git
cd MQTV
bash scripts/deploy-docker.sh
```

脚本会在项目目录生成 `.env` 和随机密钥，已有文件会复用。首次安装无需提前复制空白模板。

| 入口 | 默认地址 |
| --- | --- |
| 首页 | `http://服务器IP:18080/` |
| 直播 | `http://服务器IP:18080/live` |
| 管理后台 | `http://服务器IP:18080/admin` |

**前台公开访问，首页没有后台入口。** 请直接打开 `/admin`，输入服务器 `.env` 中的 `ADMIN_KEY`。以上地址用于本机或可信内网测试，公网访问请先配置 HTTPS。

如需更换端口，可运行 `bash scripts/deploy-docker.sh 19080`。已有部署请先确认原数据卷。使用发布镜像、免 Docker 安装或升级现有站点，请看[部署与更新](docs/deployment.md)。

## 添加第一个数据源

**首页有推荐，但搜不到影片？** 推荐榜单和播放线路来自不同服务。全新部署后，请在后台添加自己的数据源。

| 地址类型 | 后台操作 |
| --- | --- |
| 点播接口 | 进入「点播源」→「添加点播源」，填写名称和接口地址，点击「检测源」 |
| 直播列表 | 进入「直播源」→「添加直播源」，填写 M3U / M3U8 地址，可选填 XMLTV 节目单 |
| 订阅链接 | 进入「配置订阅」→「添加订阅」，填写地址，点击「同步订阅」，检查导入的源和启用状态 |

确认所需的源已启用，点击 **保存配置**，再刷新前台。搜索片名，点开卡片试播一集，或到直播页选一个频道确认画面正常。

> 访客可以看到已启用的源地址。订阅入口和管理密钥保留在后台。不要把含私人凭证的播放地址开放给访客。

## 功能一览

| 场景 | 可以做什么 |
| --- | --- |
| 找片 | 从影视榜单、豆瓣分类或 Bangumi 新番日历进入搜索。多个来源陆续返回，同名同年份的影片聚合到一张卡片 |
| 选线路 | 点击卡片后，优先打开最先返回有效剧集的线路。也可以展开线路查看画质，播放时手动换源并保留集数 |
| 追剧 | 在本机续播、倍速观看、自动连播。给一部剧标记片头、中段和片尾，后续剧集沿用这些标记 |
| 看直播 | 按分组搜索、收藏和切换频道，查看当前及下一档节目。支持 HLS 和 HTTP-FLV |
| 离线观看 | 在播放页下载本集并保存为 MP4。直连受限时可为新任务开启服务器中转 |
| 管理站点 | 在独立后台设置站名、公告、推荐来源和播放选项，批量检测源、定时更新订阅、备份配置和查看访客统计 |

全站配置保存在服务器数据卷中。观看历史、进度和设备偏好保存在当前浏览器，换设备前可在后台导出浏览器数据。

## 文档

| 我想了解 | 入口 |
| --- | --- |
| 部署和维护 | [Docker、独立包与自动部署](docs/deployment.md) · [环境变量](docs/configuration.md) |
| 管理网站 | [后台设置、备份和访问统计](docs/admin.md) · [订阅格式、TVBox 与资源目录](docs/sources.md) |
| 使用播放器 | [点播、直播、快捷键与下载](docs/usage.md) |
| 接入解析服务 | [托管 drpyS 引擎](docs/drpy-integration.md) · [央视公开点播验证记录](docs/cctv-source-verification.md) |
| 参与开发 | [本地开发与测试](docs/development.md) · [模块地图与联调指南](AGENTS.md) |

## ⭐ Star History

<p align="center">
  <a href="https://www.star-history.com/?repos=MaoLikeQvQ%2FMQTV&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=MaoLikeQvQ/MQTV&amp;type=date&amp;legend=top-left&amp;theme=dark" />
      <img src="https://api.star-history.com/chart?repos=MaoLikeQvQ/MQTV&amp;type=date&amp;legend=top-left" alt="查看 MQTV 的 GitHub Star 增长趋势" />
    </picture>
  </a>
</p>

## ❤️ 特别鸣谢

感谢 [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV) 的原作者和每一位贡献者。从输入片名、汇总多个来源的搜索结果，到点开影片、切换直播频道，MQTV 的这些功能都建立在 LibreTV 的开源代码之上。

在此基础上，我们重新设计了首页、播放页和直播页，增加了独立管理后台、统一的数据源管理和托管解析服务。MQTV 由本仓库独立维护。

如果你喜欢 MQTV，也欢迎给 [LibreTV 点一颗 Star](https://github.com/LibreSpark/LibreTV)，或通过[爱发电支持原作者](https://afdian.com/a/veehub)。

[LibreTV 原版 README 存档](docs/upstream/LibreTV-README.md) 对应 [上游 2.24.4 · 8b81d20](https://github.com/LibreSpark/LibreTV/blob/8b81d2028160ec34a8b1141a1a878c4f13d5460b/README.md)。部署 MQTV 请使用[本项目的部署说明](docs/deployment.md)。

## 🛠️ 开源项目致谢

感谢以下项目的开发者和维护者。

| 项目 | 在 MQTV 中的用途 |
| --- | --- |
| [Next.js](https://github.com/vercel/next.js) · [React](https://github.com/react/react) · [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | 构建主站、管理后台与响应式界面 |
| [ArtPlayer](https://github.com/zhw2590582/ArtPlayer) · [hls.js](https://github.com/video-dev/hls.js) · [mpegts.js](https://github.com/xqq/mpegts.js) | 点播播放器、HLS 与 HTTP-FLV 直播 |
| [mux.js](https://github.com/videojs/mux.js) | 将下载的视频分片封装为 MP4 |
| [Dexie.js](https://github.com/dexie/Dexie.js) | 在浏览器中保存观看历史与播放进度 |
| [60s](https://github.com/vikiboss/60s) | 提供影视榜单数据 |
| [drpyS / drpy-node](services/drpy/upstream/NOTICE.md) | 为可选的托管解析服务提供运行引擎 |

## 📄 开源许可证

MQTV 沿用 LibreTV 的 [GNU AGPL-3.0 许可证](LICENSE)。请保留原作者的版权和许可声明。

第三方组件遵循各自的许可证。可选 drpyS 引擎的来源、固定版本和许可说明见 [NOTICE](services/drpy/upstream/NOTICE.md) 与 [COPYING](services/drpy/upstream/COPYING)。
