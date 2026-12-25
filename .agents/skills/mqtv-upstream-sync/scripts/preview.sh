#!/usr/bin/env bash
# 比较两个已存在的提交。临时合并对象随预演结束清理，不更新分支、索引或工作区。
set -euo pipefail
export LC_ALL=C GIT_NO_LAZY_FETCH=1

if (( $# < 1 || $# > 2 )); then
  echo '用法: bash preview.sh <上游提交或引用> [MQTV 提交或引用，默认 HEAD]' >&2
  exit 2
fi
upstream=$(git rev-parse --verify --end-of-options "${1}^{commit}")
local_tip=$(git rev-parse --verify --end-of-options "${2:-HEAD}^{commit}")
if ! bases=$(git merge-base --all "$local_tip" "$upstream"); then
  echo '无法确定共同祖先，请检查仓库、引用和浅克隆历史。' >&2
  exit 2
fi
base=${bases%%$'\n'*}
counts=$(git rev-list --left-right --count "$local_tip...$upstream")
read -r ours theirs <<< "$counts"
printf 'MQTV %s（独有 %s）\n上游 %s（独有 %s）\n比较基点 %s\n' "$local_tip" "$ours" "$upstream" "$theirs" "$base"
if [[ "$bases" != "$base" ]]; then
  echo '存在多个共同祖先，路径重叠仅按上方基点估算。'
fi

temp=$(mktemp -d "${TMPDIR:-/tmp}/mqtv-preview.XXXXXXXX")
trap 'rm -r -- "$temp" </dev/null' EXIT
git -c core.quotePath=false diff --no-renames --name-only "$base" "$local_tip" | sort -u > "$temp/ours"
git -c core.quotePath=false diff --no-renames --name-only "$base" "$upstream" | sort -u > "$temp/theirs"
comm -12 "$temp/ours" "$temp/theirs" > "$temp/shared"
printf '\n双方改动的同名路径（%d）\n' "$(wc -l < "$temp/shared")"
cat "$temp/shared"

# merge-tree 会写入树和 blob。仅从真实对象库读取，所有新对象都写到临时目录。
objects=$(git rev-parse --path-format=absolute --git-path objects)
mkdir "$temp/objects"
export GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects${GIT_ALTERNATE_OBJECT_DIRECTORIES:+:$GIT_ALTERNATE_OBJECT_DIRECTORIES}"
export GIT_OBJECT_DIRECTORY="$temp/objects"
status=0
git -c core.quotePath=false merge-tree --write-tree --name-only --no-messages "$local_tip" "$upstream" > "$temp/merge" || status=$?
case "$status" in
  0) echo 'Git 预演无冲突，仍需核对业务兼容性。' ;;
  1)
    # 第一行为模拟合并生成的树 ID，后续才是冲突路径。
    tail -n +2 "$temp/merge" > "$temp/conflicts"
    printf '\nGit 预演冲突路径（%d）\n' "$(wc -l < "$temp/conflicts")"
    cat "$temp/conflicts"
    ;;
  *) echo 'Git 预演失败，请检查上方错误及 merge-tree 选项支持。' >&2; exit "$status" ;;
esac
