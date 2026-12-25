# MQTV 开发指南

MQTV 是 LibreSpark/LibreTV 的二次开发版本。默认用简体中文沟通。接到需求先确定用户从哪个页面操作、谁保存数据、哪个页面消费结果，再按下表选修改入口和联调范围。

## 项目 Skills

定位模块先查下方地图。遇到以下任务时，读取对应的 `SKILL.md`，按本次影响范围执行。

- [`$mqtv-playback-regression`](.agents/skills/mqtv-playback-regression/SKILL.md) 用于复现和回归搜索、选源、换集续播、下载或直播问题。
- [`$mqtv-upstream-sync`](.agents/skills/mqtv-upstream-sync/SKILL.md) 用于预演 LibreTV 合并、区分重叠文件与冲突，并将上游功能接入 MQTV。只问可行性时停在评估。
- [`$mqtv-release-check`](.agents/skills/mqtv-release-check/SKILL.md) 用于发布前检查或排查 CI 失败、镜像推送、部署跳过和回退。

## 先判断要不要联调

- **只改样式、文案或纯计算**：验证受影响的页面或函数即可。布局要看桌面、窄屏和深浅色。计算规则要覆盖正常输入、边界值和旧格式。
- **改请求、响应、缓存键或路由参数**：沿调用方和消费方各走一遍。改了搜索结果结构，就要从搜索卡片点进播放页，不能只看接口返回。
- **改全站设置、订阅或设备存储**：至少走一次写入、重新读取、刷新后生效。涉及后台下发时，用独立访客窗口复核。涉及设备同步时，用同一浏览器的两个标签页复核。
- **改播放、下载、直播、引擎或镜像**：需要相应运行环境。说明使用了模拟响应、本地样片、真实源还是实际容器，分别报告通过范围和未验证项。

## 模块地图

主站使用 Next.js App Router、React、TypeScript 严格模式和 Tailwind CSS。`@/` 指向 `src/`。表内页面路径相对 `src/app/`，组件名在 `src/components/`，业务逻辑在 `src/lib/`。例如 `/api/search` 的服务端入口是 `src/app/api/search/route.ts`。前台请求优先看 `client-api.ts` 和 `types.ts`，后台管理请求从 `admin-console.tsx` 追踪。

### 首页、推荐与点播

| 需求 | 从哪里改、还会影响哪里 | 需要怎样联调 |
| --- | --- | --- |
| 改首页布局、菜单、颜色 | 从 `page.tsx` 进入 `home-shell.tsx`，卡片看 `video-card.tsx`，主题看 `theme.tsx` 和 `globals.css` 中的语义色。共享抽屉见 `drawer.tsx` | 纯样式无需后端。改共享组件时也打开播放页和直播页，检查窄屏菜单、弹窗关闭与滚动 |
| 改推荐分类、翻页、封面 | `home-discovery.tsx` 决定频道、查询键和分页。自定义分类看 `device-preferences.tsx`、`douban-categories.ts`，封面回退看 `smart-image.tsx` 和 `utils.ts` 的 `buildImageCandidates` | 改数据时按来源联调 `/api/douban`、`/api/bangumi/calendar` 或 `/api/hot-list`。切频道后不串列表，豆瓣自定义分类只作用于「为你推荐」 |
| 搜不到、结果不准、排序不对 | `/api/search` 负责逐源请求和过滤，`cms-parser.ts` 的 `filterRelevantResults` 决定保留项，`video-card.tsx` 的 `aggregateResults` 负责分组，`page.tsx` 调用 `sortSearchResults` 排序 | 只改排序可用固定数据。改过滤或返回结构需核对逐源流式结果、最终结果、返回首页后的缓存。覆盖同名不同年份、不同季、单源超时 |
| 改卡片点击、线路或详情 | `page.tsx` 的 `openPlayback` 写入 `playbackLinesKey`，`watch/page.tsx` 读取并用 `playback-lines.ts` 补充线路。详情走 `/api/detail`。保留卡片直达播放、单独展开线路的交互 | 联调搜索 → 点击卡片 → 播放 → 换源。再直接刷新播放链接，确认缺少首页缓存时仍可恢复正确影片和集数 |
| 改画质探测、排序或重试 | 从 `use-quality-probe.ts`、`quality-badge.tsx` 跟到 `/api/quality`、`quality-probe.ts` 和 `quality.ts`。普通 CMS 可以预探测，央视、T4 和 drpy 使用播放实测值 | 改探测逻辑要联调卡片和 `switch-source.tsx`。检查展开、快速收起再展开、超时重试和实际播放后的画质更新 |
| 接入新点播源或规则 | CMS 看 `cms-parser.ts`，内置央视看 `cctv-spider.ts`，T4 和托管 drpy 看 `spider-source.ts`、`spider-bridge.ts`。托管规则放在 `services/drpy/rules/`，由 `services/drpy/server.mjs` 加载 | 联调后台添加与启用 → 前台搜索 → 详情 → 选集 → 实播。Spider 剧集引用经 `/api/play` 解析。新增源类型还要核对源测试、订阅导入、分享导出和历史恢复 |

### 播放、下载与直播

| 需求 | 从哪里改、还会影响哪里 | 需要怎样联调 |
| --- | --- | --- |
| 换集、换源、续播、倍速或跳过片段 | `watch/page.tsx` 管选集与线路，`player-shell.tsx` 管 ArtPlayer 和媒体事件。恢复逻辑看 `playback-recovery.ts`，标记看 `skip-mark-panel.tsx` 和 `skip-marks.ts`，进度看 `db.ts` | 用多集样片确认播放时间推进、换源保留集数、倍速跨集、刷新续播。片尾按距结尾时长计算，用不同时长的两集验证 |
| HLS 加载、代理、广告过滤和缓存 | 看 `hls-loader.ts`、`m3u8.ts`、`proxy-handlers.ts`、`video-cache.ts` 和 `video-prefetcher.ts`。区分点播 `/api/proxy` 与直播 `/api/live/stream` | 改共享清单处理时同时验证点播、直播及下载中转。检查相对分片地址、带签名参数的链接、子清单和直连失败后的回退 |
| 下载暂停、取消、导出 MP4 | 从 `watch/page.tsx` 的 `enqueueDownload` 到 `download-manager.tsx`。全局管理器挂在 `providers.tsx`。分片、封装和保存分别看 `m3u8-downloader.ts`、`mp4-transmuxer.ts`、`download-targets.ts`、`download-saver.ts` | 用本地 HLS 样片验证暂停、恢复、切页面和再次保存。检查 IndexedDB 任务状态，并区分已写入设备和已生成待保存。确认输出文件可读取 |
| 直播频道、分组、节目单或切台 | `live/page.tsx` 协调频道和快捷键，`live-channel-list.tsx` 管列表，`live-epg-panel.tsx` 管节目单，`live-player.tsx` 管 HLS、HTTP-FLV。解析看 `m3u-parser.ts`、`xmltv.ts` | 纯列表筛选可用固定频道。改数据或播放时联调 `/api/live/` 下的 playlist、epg、probe、stream。验证切台后旧流释放，搜索框和弹窗聚焦时快捷键不误触 |

### 后台、数据与设备

| 需求 | 从哪里改、还会影响哪里 | 需要怎样联调 |
| --- | --- | --- |
| 新增全站设置 | 在 `site-config-types.ts` 补类型和默认值，在 `site-config-validation.ts` 补白名单和旧配置兼容，再接 `admin-console.tsx`。通过 `/api/admin/config` 保存，检查 `/api/status` 和 `subscription-sync.ts` 的 `applyEnvPresets` | 后台保存 → 重开后台 → 刷新访客页 → 验证真实行为。例如改自动连播，要播放到本集结束。两个后台页面用同一旧修订保存时，后提交应收到 409 |
| 新增本机偏好 | 入口在 `device-preferences.tsx`，默认值、持久化和迁移看 `store.ts`、`persist-storage.ts`。区分设备字段与 `managedFields` 中的全站托管字段 | 本机偏好通常只需浏览器联调。验证刷新、跨标签页同步和已有设置恢复。音量增强被点播和直播共用，两边都要测 |
| 改源管理、普通订阅或资源目录 | `admin-source-editor.tsx` 和 `admin-console.tsx` 管草稿。手动与定时同步共用 `source-list-handler.ts`、`managed-subscription.ts`。目录快照见 `source-presets.ts`，调度入口是 `src/instrumentation.ts` 和 `source-catalog-sync.ts` | 验证同步后保存、启停、失败保留旧快照，再查访客可用源。普通订阅按各自周期，统一目录每四天刷新。开发模式不启动调度，手动同步成功不能证明定时任务运行 |
| 修改备份、迁移或 TVBox 导出 | 在 `admin-data-panel.tsx` 区分全站配置、设备备份和源分享。设备导入看 `parseDeviceBackup`、`migrateBrowserSettings` 和 `db.ts`。TVBox 导入导出看 `tvbox-parser.ts`、`tvbox-export.ts` | 用独立浏览器和临时数据目录做导出、导入、刷新、回读。覆盖旧格式、损坏文件、已停用订阅、历史续播。导出检查实际文件内容，勿拿真实订阅测试公开发布 |
| 访客统计不准 | `visitor-tracker.tsx` → `visitor-client.ts` → `/api/visit` → `visitor-store.ts`。后台从 `/api/admin/visitors` 读取，由 `visitor-stats.tsx` 展示 | 联调前台上报和后台读数。检查同一浏览器多标签页、跨北京时间零点、存储不可用。按访客标识去重，避免把上报次数当人数 |

## 如何排查后台已关闭自动连播，前台仍然跳集

先用两集以上的测试片，在后台保存后刷新访客页。沿 `autoplayNext` 找到第一个值不符合预期的位置，定位后只改对应环节。

1. **后台没有保存**。在 `admin-console.tsx` 检查开关和 PUT 请求体中的 `site.autoplayNext`，再用后台 GET 回读。若传入 `false` 却变回默认值，查 `site-config-validation.ts`。只有字段缺失才应使用默认值。
2. **后台已保存，前台收到旧值**。对照 `/api/status` 的响应和 `providers.tsx` 的状态查询，检查是否重新请求、是否读到同一份站点配置。
3. **前台收到正确值，行为仍不对**。检查 `applyEnvPresets` 写入的 `store.autoplayNext`、跨标签恢复和 `watch/page.tsx` 的结束处理。区分自然播放结束、跳过片尾和用户手动点击下一集。
4. **回归验证**。关闭时播放结束应停在本集，手动下一集仍可用。开启后非末集应继续播放，末集不越界。补测缺少该字段的旧配置。

## 跨模块修改时先检查

- **接口与状态**。改字段时顺着服务端校验、返回类型、客户端调用、查询键、缓存和持久化逐层检查。前台 `providers.tsx` 先恢复 Zustand，再拉取 `/api/status` 应用托管设置。保留设备原值，避免跨标签页同步覆盖全站配置。历史定位依赖 `sourceKey`、`vodId` 和集数，修改标识需考虑旧记录。
- **管理权限**。前台公开访问，后台入口为 `/admin`。管理接口调用 `admin-guard.ts` 的 `guardAdminRequest`。未配置 `ADMIN_KEY` 返回 503，缺少或错用 Bearer 密钥返回 401。公开状态仅返回允许下发的站点设置与启用源，不暴露订阅地址、管理密钥或引擎密钥。
- **配置写入**。`site-config.ts` 以 `DATA_DIR/site-config.json` 为准。配置缺失才初始化，已保存空列表要保留。写入走 `saveSiteConfig` 的修订号检查和原子替换。测试写操作前使用临时 `DATA_DIR`，避免覆盖用户现有数据。
- **外部请求**。复用 `fetch-utils.ts`、`ssrf.ts` 和 `upstream-limits.ts` 的地址校验、重定向检查、超时及大小限制。`LIVE_ALLOW_PRIVATE` 仅适用于直播链路。托管 drpy 只访问部署方配置的服务和允许的模块，订阅中的远程脚本不自动执行。
- **协作与隐私**。先看 `git status -sb`，保留已有改动和暂存状态。并行开发时给共享文件指定一个写入者，尤其是首页、播放页、`store.ts`、`types.ts` 和 `client-api.ts`。不要把密钥、私有源、运行快照或带真实地址的日志写入示例、测试或提交。

## 运行和验收

用 npm 和 `package-lock.json`，脚本以 `package.json` 为准。先确认已有服务和端口，避免在同一工作目录并发执行开发服务与生产构建，两者共用 `.next/`。

| 场景 | 命令或检查 |
| --- | --- |
| 首次安装与开发 | 干净检出中运行 `npm ci`，用 `npm run dev` 启动主站，默认端口 8080。检查 `/api/health` 和实际页面 |
| 需要托管 drpy | 首次安装用 `npm run drpy:install`，联合启动用 `npm run dev:drpy`。引擎默认端口 5757，推荐 Node 22，主站使用更高版本时用 `DRPY_NODE_BIN` 指向 Node 22 |
| 只改搜索或线路 | `npm test -- src/app/api/search/route.test.ts src/lib/cms-parser.test.ts src/components/video-card.test.ts src/lib/playback-lines.test.ts` |
| 改后台配置、订阅或设备恢复 | `npm test -- src/app/api/admin/config/route.test.ts src/lib/source-catalog-sync.test.ts src/components/admin-data-panel.test.ts src/lib/persist-storage.test.ts` |
| 改播放、下载或直播 | 按需选取 `npm test -- src/lib/playback-recovery.test.ts src/lib/m3u8-downloader.test.ts src/lib/download-saver.test.ts src/lib/live-channel-filter.test.ts src/app/api/live/probe/route.test.ts` |
| 跨模块或准备发布 | 逐项确认 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`。验证独立包时用 `DOCKER_BUILD=1 npm run build` |
| 改部署脚本或镜像 | `node scripts/check-release-files.mjs`、`bash -n scripts/deploy.sh`、`node --test scripts/deploy-check.mjs scripts/deploy-docker-check.mjs`。脚本测试模拟 Docker，镜像改动还要实际构建、启动并检查健康状态 |

Vitest 在 Node 环境运行，发现 `src/**/*.test.ts`。优先运行本次改动附近的测试，再按影响范围扩大。浏览器验证记录入口、操作、可观察结果和未覆盖场景。排查问题时先给复现路径与证据，区分已确认原因和待验证推测。

## 上游同步和发布

- **同步 LibreTV**。先检查远程地址、共同祖先、双方独有提交和重叠文件。优先保留 MQTV 的界面、卡片直达播放、独立后台、统一源配置、央视及 Spider 支持、Docker 部署。把上游修复和新功能接入当前入口，逐处处理冲突。评估合并时使用独立工作区，按用户授权执行合并和推送。
- **引擎构建**。旧 drpy 上游下载地址曾返回 404。`Dockerfile.drpy` 从固定摘要的历史镜像复制两份文件，`scripts/install-drpy.mjs` 在本地安装时读取同一镜像的压缩层。保留 `c80aa30` 对应的 GHCR 镜像版本。变更时同时检查两种安装方式与 SHA-256 校验，见 [drpy 接入说明](docs/drpy-integration.md)。
- **发布排障**。`.github/workflows/ci.yml` 负责多版本 Node 检查。`.github/workflows/docker-publish.yml` 依次验证、发布主站与 drpy 镜像、检查容器，满足条件后执行 `scripts/deploy.sh`。只有 `main` 且仓库变量 `DEPLOY_ENABLED=true` 才会部署。主站发布成功后 drpy 仍可能失败，分别确认两份镜像与部署结果。勿擅自切换部署开关、改密钥或重建数据卷，详见 [部署说明](docs/deployment.md)。
