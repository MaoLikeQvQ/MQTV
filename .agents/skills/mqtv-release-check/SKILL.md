---
name: mqtv-release-check
description: 发布前检查和 MQTV CI/CD 排障。用于定位 GitHub Actions 失败邮件、主站或 drpy 镜像构建、GHCR 推送、冒烟测试、部署跳过或回退问题。单纯诊断不触发发布。
---

# MQTV 发布检查和排障

从仓库根目录开始。先定位用户给出的提交和工作流，确认是发布前自查、历史故障排查还是修复。按对应提交的流程判断，尤其要区分修复前后的 drpy 构建方式。

## 定位失败步骤

- 用仓库、完整提交 SHA、分支或标签、事件和运行次数锁定一次执行。只有截图时，先报告已知的作业状态。可通过 GitHub Actions 页面或已授权的 CLI 查看该次作业、失败步骤和首条相关错误。重跑过的作业要区分 attempt。读取私有日志前说明用途，只摘录脱敏后的必要行。
- `.github/workflows/ci.yml` 是 Node 多版本检查，分别看各版本。手动独立包见 `.github/workflows/release-standalone.yml`，检查 `DOCKER_BUILD=1`、静态资源、产物排除项和启动测试。镜像流程以 `.github/workflows/docker-publish.yml` 为准。
- 对旧提交用 `git show "$sha:.github/workflows/docker-publish.yml"` 对照当时的步骤，再查同一提交的 Dockerfile 和脚本。不要仅凭邮件中的注解数量、上一次故障或本机测试推断失败原因。

## 沿镜像发布顺序核实

| 阶段 | 核查证据和分支 |
| --- | --- |
| verify | 检查受限文件、npm 安装、类型、单测和部署脚本。失败时后续任务被阻断。PR 验证通过后仍会跳过 publish |
| publish 登录与构建 | 依次检查 GHCR 登录、主站 `Dockerfile`、`Dockerfile.drpy`。每份镜像分别记录本次 `sha-完整提交号` 对应的推送结果与 digest。main 才更新 latest，版本标签另发同名标签。主站完成时引擎仍可能失败 |
| publish 冒烟 | 两份镜像可能都已推送。按此次 digest 检查隔离容器内主站 `8080/api/health` 和带临时 `x-api-key` 的 drpy `5757/health`。主站 `/api/status` 的 `defaultSources`、`defaultLiveSources`、`defaultSubscriptions` 要分别为空数组。此处主站关闭了引擎，只验证两个容器各自启动 |
| deploy 跳过 | 依次核实 publish 成功、引用为 `refs/heads/main`、仓库变量 `DEPLOY_ENABLED` 为字符串 `true`。若前置作业已失败，跳过本身不能说明变量的值。服务运行时的 `DRPY_ENABLED` 控制引擎启用，与部署开关分开 |
| deploy 失败 | 查 SSH 和主机指纹、部署目录、Compose 与锁、拉取、启动健康状态。按 `scripts/deploy.sh` 确认是否开始更新。拉取失败时还未重启。更新失败后仅在已有 `.env.release` 时尝试恢复旧镜像对。核实回退结果，回退成功仍保留本次失败状态 |

**引擎构建失败时**，先按报错区分镜像拉取、文件复制和校验失败。当前 `Dockerfile.drpy` 从固定的 linux/amd64 归档镜像复制 JS 与 WASM，`scripts/install-drpy.mjs` 在本地安装时读取对应压缩层。镜像摘要、层摘要、两个文件的 SHA-256 各有用途。查 `docs/drpy-integration.md` 并保留依赖的历史镜像，不能靠跳过校验修复。即使传 `--verify-only` 也可能写入 `.runtime`，复现时用临时副本。

## 本地验证与交付

按问题选择命令。以下检查无需连接生产环境。第一项只检查 Git 已跟踪的已知敏感路径，脚本测试使用模拟 Docker。

```bash
node scripts/check-release-files.mjs
bash -n scripts/deploy.sh
bash -n scripts/deploy-docker.sh
node --test scripts/deploy-check.mjs scripts/deploy-docker-check.mjs
```

应用改动按 `AGENTS.md` 运行类型、lint、测试与构建。改镜像时在干净上下文按工作流构建并用临时容器验证，不挂载现有数据卷。若改动影响主站调用引擎，再单独联调一次托管源解析。无法运行的步骤注明限制。

将根因证据与待确认项分开，逐项列出主站镜像、drpy 镜像、冒烟、部署和必要时的回退结果。诊断期间不运行部署脚本、不更改变量或密钥。重跑 publish 可能覆盖标签并触发部署，按用户已有授权范围操作。修复后按新 SHA 回查，避免把历史失败当成新版本结果。
