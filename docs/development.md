# 本地开发与测试

主站使用 Next.js App Router、React、TypeScript 和 Tailwind CSS。使用 Node.js 22 和 npm 可以同时开发主站与 drpy。依赖和实际命令见 [package.json](../package.json)。

## 启动主站

在干净的仓库根目录执行以下命令。需要进入后台时，将自己生成的管理密钥放入本地 `.env.local` 的 `ADMIN_KEY` 字段。请勿提交该文件。

```bash
npm ci
npm run dev
```

打开 [首页](http://localhost:8080/)、[后台](http://localhost:8080/admin) 或[健康检查](http://localhost:8080/api/health)。健康接口只能确认服务就绪。要验证搜索与播放，先在后台添加获准使用的测试源，保存后刷新前台。

如需验证导入和配置写入，可在启动前为当前终端设置单独的测试目录，避免写入现有配置。

```bash
export DATA_DIR="$(mktemp -d)"
```

## 同时开发 drpy

停止同一工作区的主站后再联合启动。首次安装需要访问 GHCR。引擎默认端口为 5757，详见[引擎接入说明](drpy-integration.md)。

```bash
npm run drpy:install
npm run dev:drpy
```

## 验证改动

先按[模块地图](../AGENTS.md)选择定向测试。较大改动可在根目录逐项执行下列检查。开发服务与生产构建共用 `.next`，构建前请停止该目录下的开发进程或改用独立工作区。

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

生产模式用 `npm start` 启动主站，联合启动用 `npm run start:drpy`。验证独立包时使用 `DOCKER_BUILD=1 npm run build`。开发模式不运行订阅与资源目录定时任务。

Vitest 在 Node 中执行。改动搜索或播放时，还需在浏览器中验证搜索、卡片直达、换源、切集与刷新续播。调整后台设置时，从管理员保存一直检查到访客刷新后的行为。模拟接口、样片实播和真实源联调分开记录。

## 维护入口

- [播放回归](../.agents/skills/mqtv-playback-regression/SKILL.md) 按改动选择搜索、播放器、直播或下载测试。
- [上游同步](../.agents/skills/mqtv-upstream-sync/SKILL.md) 先预演冲突，再按模块适配。根目录 README 描述 MQTV，上游原文保存在 [LibreTV README 存档](upstream/LibreTV-README.md)。更新存档时同步核对首页的上游提交链接。
- [发布检查](../.agents/skills/mqtv-release-check/SKILL.md) 分别核实主站和 drpy 构建、镜像冒烟测试及部署状态。
