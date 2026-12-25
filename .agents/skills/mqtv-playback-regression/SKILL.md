---
name: mqtv-playback-regression
description: 播放回归和故障复现。用于验证 MQTV 从搜索到播放、选源换集、续播、HLS 下载或直播切台的改动，排查卡片能点却播不了、下载卡住等跨页面问题。
---

# MQTV 播放回归

先看根目录 `AGENTS.md` 中受影响的模块。根据用户报告或实际差异选择下列场景。先复现原操作并找出第一个偏离预期的环节，再验证修复。只要求排查时保留现场，不修改业务代码。

## 准备可重复的环境

- 先核对当前服务版本与 `/api/health`。按需在仓库根目录使用 `npm run dev` 或 `npm run dev:drpy`，主站默认 8080。另起实例时隔离工作目录、端口和 `.next`，避免干扰已有开发服务。
- 用独立浏览器上下文。需改后台配置时，在独立测试实例启动前设置临时 `DATA_DIR`，使用测试密钥和测试源，避免访问用户私有订阅。用浏览器请求拦截模拟接口时，记录拦截范围，保留正常页面操作和媒体事件。勿为本地样片放宽服务端地址校验。
- 点播可用两个来源、两集不同长度的样片，其中一个来源延迟或无有效剧集。直播和下载按需另备两路可辨识的频道或多分片 HLS。复用用户已授权的测试素材。

## 按影响选择检查

**搜索、卡片和线路**。从首页搜索框进入 `/?s=关键词`。冷请求看 `POST /api/search?stream=1` 的逐源 `source` 与最终 `done`。服务端缓存命中可能只有 `done`，从播放页返回也可能命中浏览器内查询缓存。核对同名不同年、不同季和慢源，检查卡片最终排序。

点击卡片后检查 `openPlayback` 写入的 `playbackLinesKey` 和 `/watch` 的 `auto=1`。播放页会用普通 JSON 的 `/api/search` 补查线路，模拟时同时处理两种返回格式。`firstAvailableDetail` 应选中有剧集的详情并移除 `auto`。核对最后的 `source`、`id` 和集数。仅 Spider 剧集引用需要 `/api/play`。直接刷新同一链接，再验证手动换源。

**播放、续播与连播**。确认媒体实际出画、相隔几秒两次读取的 `video.currentTime` 递增。选择第二集再换到也有第二集的源，检查集数。用至少 30 秒的样片播放到约 15 秒，暂停，确认 IndexedDB 进度已写入，再刷新。使用带 `source`、`id`、同一 `index` 且无 `position` 的链接。显式进度优先于存储记录，裸 `/watch?url=` 无法证明历史恢复。当前恢复条件为进度超过 10 秒，且离结尾超过 2 秒。

改连播时对照后台保存值、访客 `/api/status` 与 `store.autoplayNext`。分别验证自然结束、手动下一集和末集，改跳片尾时再用两种片长复核。

**下载和 HLS**。从「下载本集」发起慢速多分片任务。暂停后等待在途请求结束，观察是否停止调度新分片。继续后检查新请求和任务 `finished` 增长，切页后再查。另起任务取消并检查是否重新出现。区分 `completed`、`savedToDisk` 和实际可打开的 MP4。只在内存中待保存的文件刷新后可能需要重新下载。

**直播**。在 `/live` 从频道列表切台，核对旧流释放、新频道画面与播放时间。按操作检查 `/api/live/` 下的 playlist、epg、probe、stream。直连成功时可能不经代理，探测通过仍需实播。改共享清单或代理时，用相对分片、子清单和带查询参数的链接同时复核点播、下载与直播。

## 可选的定向测试

在根目录按影响选择命令，模块地图中另有后台和订阅测试。

```bash
npm test -- src/app/api/search/route.test.ts src/lib/cms-parser.test.ts src/components/video-card.test.ts src/lib/client-api.test.ts src/lib/playback-lines.test.ts src/app/api/detail/route.test.ts src/app/api/play/route.test.ts
npm test -- src/lib/playback-recovery.test.ts src/lib/skip-marks.test.ts src/lib/m3u8.test.ts src/lib/proxy-handlers.test.ts
npm test -- src/lib/m3u8-downloader.test.ts src/lib/download-targets.test.ts src/lib/download-saver.test.ts src/lib/mp4-transmuxer.test.ts
npm test -- src/lib/live-channel-filter.test.ts src/lib/live-channel-match.test.ts src/lib/m3u-parser.test.ts src/lib/xmltv.test.ts src/app/api/live/probe/route.test.ts
```

逐项报告操作、预期、实际、证据和未覆盖范围。分开标记 Node 测试、模拟接口、本地样片实播、真实源联调和设备保存。链接只保留排查所需的字段名和脱敏值。
