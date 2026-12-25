---
name: mqtv-upstream-sync
description: 上游同步与合并评估。比较 MQTV 与 LibreSpark/LibreTV 的差异、预演合并冲突，或在用户要求同步时保留 MQTV 界面和后台并适配上游修复与新功能。
---

# 同步 LibreTV 到 MQTV

从仓库根目录执行。先读 `AGENTS.md` 的模块地图与上游策略。区分评估、落地合并、推送三种范围。只问可行性时，给出预演结果和适配成本，保留当前分支、暂存区和远程配置。

## 确定两端并预演

1. 用 `git status -sb`、`git remote`、`git log -1 --oneline` 确认当前分支与本地改动。核对远程所属仓库，避免把 MQTV 的 origin 当成 LibreTV。已有未完成合并时先用 `git ls-files -u` 和 `git rev-parse MERGE_HEAD` 确认对象，勿再次合并或擅自中止。
2. 采用用户指定的上游提交或分支。只比较本地引用时注明基准。若需最新的 LibreSpark/LibreTV main，可从 MQTV 根目录运行以下示例。使用独立临时克隆，不改原仓库的 FETCH_HEAD。临时克隆不含未提交内容。

   ```bash
   set -eu
   preview="$PWD/.agents/skills/mqtv-upstream-sync/scripts/preview.sh"
   mqtv_sha=$(git rev-parse HEAD)
   scratch=$(mktemp -d)
   git clone --local --no-checkout --shared . "$scratch/repo"
   cd "$scratch/repo"
   git fetch --no-tags https://github.com/LibreSpark/LibreTV.git refs/heads/main
   upstream_sha=$(git rev-parse --verify FETCH_HEAD)
   bash "$preview" "$upstream_sha" "$mqtv_sha"
   git log --oneline "$mqtv_sha..$upstream_sha"
   git diff --stat "$mqtv_sha...$upstream_sha"
   ```

3. 两端提交已在本地时可直接运行 `bash .agents/skills/mqtv-upstream-sync/scripts/preview.sh <上游引用> [MQTV引用]`，第二个参数默认 HEAD。[预演脚本](scripts/preview.sh) 不获取远程数据。冲突时照常输出报告，非零退出表示预演未完成。

4. 报告双方独有提交数、同名改动和 Git 冲突，重命名单独查 `git diff --name-status -M "$mqtv_sha...$upstream_sha"`。上游独有为零时无需再次合并。单独列出未提交改动可能受影响的路径。没有共同祖先时核对远程和历史完整性。评估结束后清理本次临时克隆，若要继续合并，先确保原仓库可解析同一上游 SHA。

## 按功能决定取舍

对同一功能，分别看共同祖先到两端的差异。把上游独有变动归入直接采用、接入 MQTV 现有入口、保留本地实现三类。对自动合并成功的共享文件也做检查。

| 交叉点 | 适配与验证 |
| --- | --- |
| 搜索、卡片与播放 | 保留 MQTV 布局、卡片直达和独立选线。将过滤、详情与播放器修复接入 `openPlayback` 和 `/watch`，确认类型、查询键、旧历史兼容。按 `mqtv-playback-regression` 选择回归路径 |
| 设置、权限与源 | 检查上游设备设置是否已有后台托管版本。核对 `/admin` 保存、`/api/status` 下发、访客刷新以及本机偏好恢复。保留管理鉴权、央视、T4 和 drpy 入口，避免将订阅地址或密钥下发 |
| 依赖、部署和数据 | 核对清单与锁文件、环境变量、Compose 卷名、主站与引擎两份构建。保护现有数据目录和归档引擎。按 `mqtv-release-check` 选择本地检查 |

## 仅在要求合并时执行

- 用独立工作区基于已记录的 MQTV 提交试合并。逐块对照 base、ours、theirs，保留双方适用的测试。避免用全局 ours/theirs 丢弃另一侧的逻辑。仅暂存本次处理的文件。
- 确认 `git ls-files -u` 为空，检查 `git diff --cached --check` 和相对原 MQTV 的最终差异。按根目录指南验证受影响的页面、接口和构建，测试范围要包含真正落地的版本。
- 落回目标分支前重查 HEAD 与工作区，目标已变就重新评估。交代采用、改写和未引入的功能及原因，区分已解决文件冲突和已验证业务行为。仅在用户授权的范围内提交或推送，推送后按实际 SHA 跟进 CI。
