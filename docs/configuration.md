# 环境变量与数据目录

从[配置模板](../.env.example)查看可用字段。使用 `bash scripts/deploy-docker.sh` 全新安装时，直接让脚本创建 `.env`，无需事先复制模板。手动部署时请分别生成管理、代理和引擎密钥，例如每次使用 `openssl rand -hex 32` 生成一个新值。

## 站点与 Docker

| 变量 | 用途与默认值 |
| --- | --- |
| `ADMIN_KEY` | 后台管理必填。前台公开访问，旧变量 `PASSWORD` 和 `AUTH_DISABLED` 无法开启访客登录 |
| `PROXY_SECRET` | 代理签名密钥，建议单独设置。未设置时沿用旧版派生逻辑 |
| `HOST_BIND` / `HOST_PORT` | Docker 默认监听 `0.0.0.0:18080`，映射到容器 `8080`。同机反向代理可按需绑定 `127.0.0.1` |
| `DATA_DIR` | 全站配置与统计目录，源码默认 `./data`，Compose 容器内为 `/app/data` |
| `MQTV_DATA_VOLUME` | Docker 持久卷的实际名称，默认 `mqtv-data`。迁移时先查原卷名 |
| `LIBRETV_IMAGE` / `DRPY_IMAGE` | 主站与引擎的镜像引用。旧变量名 `LIBRETV_IMAGE` 在这里指向 MQTV 镜像 |
| `CATALOG_AUTO_SYNC` | 生产环境默认启用定时同步。设为 `0` 可关闭目录和普通订阅两类定时任务 |

改动容器环境变量后，按[原部署方式](deployment.md)重新创建对应容器。全站配置依赖可写持久磁盘，当前适用于单实例运行。

## 首次初始化

仅在 `DATA_DIR/site-config.json` 不存在时，主站从环境变量生成初始配置。首次保存后请在后台调整，明确保存的空列表也会保留。不要通过删除已保存的配置来让初始化变量生效。

| 变量 | 格式 |
| --- | --- |
| `DEFAULT_SOURCES` | 点播源 JSON 数组，包含 `name`、`url`，可选 `detail`、`isAdult` 和 `type` |
| `DEFAULT_LIVE_SOURCES` | 直播源 JSON 数组，包含 `name`、`url` 和可选的 `epg` |
| `DEFAULT_SUBSCRIPTIONS` | 订阅地址或对象组成的 JSON 数组。填写后在后台同步并保存。可选 `refreshDays` 为 1 至 365 天 |
| `DEFAULT_RECOMMEND_SOURCE` | `hot-list`（默认）、`douban` 或 `bangumi` |
| `DEFAULT_IMAGE_MODE` | `direct`（默认）或 `proxy`。自定义代理模板在后台设置 |

下面仅示范字段结构，使用时替换示例地址。也可以跳过这些变量，直接在[管理后台](admin.md)添加源。

```dotenv
DEFAULT_SOURCES=[{"name":"示例点播","url":"https://vod.example/api.php/provide/vod"}]
DEFAULT_LIVE_SOURCES=[{"name":"示例直播","url":"https://live.example/list.m3u","epg":"https://live.example/epg.xml.gz"}]
DEFAULT_SUBSCRIPTIONS=[{"name":"示例订阅","url":"https://media.example/sources.json","refreshDays":7}]
```

## 搜索、推荐与网络

| 变量 | 用途与默认值 |
| --- | --- |
| `SEARCH_MAX_PAGES` | 单个源搜索最多抓取的页数，默认 5，范围 1 至 50 |
| `SEARCH_SOURCE_TIMEOUT_MS` | 单个源全部搜索分页共用的时间上限，默认 10000 毫秒，范围 3000 至 60000 |
| `REQUEST_TIMEOUT` / `MAX_RETRIES` | 视频代理请求的超时和重试次数，默认 8000 毫秒、重试 1 次 |
| `USER_AGENT` | 自定义上游请求的 User-Agent |
| `FALLBACK_CORS_PROXY` | 豆瓣推荐直连失败时的备用代理地址 |
| `60S_API_BASE` | [60s](https://github.com/vikiboss/60s) 榜单服务地址。留空使用[代码中的默认实例](../src/lib/douban-weekly.ts) |
| `HTTPS_PROXY` / `HTTP_PROXY` | 服务端出网代理。代理负责实际连接与 DNS 解析，仅使用可信代理 |
| `NO_PROXY` / `no_proxy` | 逗号分隔的直连例外列表，适合无需通过代理的域名 |
| `LIVE_ALLOW_PRIVATE` | 默认关闭。设为 `1` 会放宽直播链路对内网地址的限制。启用前请确认访问范围，避免将内网服务暴露给公开访客 |

## drpyS 引擎

Docker 启用时同时配置 `DRPY_ENABLED=1`、独立的 `DRPY_API_KEY` 和 `COMPOSE_PROFILES=drpy`。主站与引擎使用同一份引擎密钥。`DRPY_MODULES` 指定允许的规则，默认 `cctv-public`。

本机独立运行时，`DRPY_BASE_URL` 默认指向 `http://127.0.0.1:5757`。Compose 使用内部地址 `http://drpy:5757`。引擎可通过 `DRPY_HOST`、`DRPY_PORT` 调整监听地址，通过 `DRPY_NODE_BIN` 指向 Node 22 可执行文件。详见[引擎接入说明](drpy-integration.md)。
