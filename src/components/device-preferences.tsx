'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '@/lib/store';
import {
  DOUBAN_NAME_MAX_LENGTH,
  DOUBAN_TAG_MAX_LENGTH,
  MAX_DOUBAN_CATEGORIES,
  type DoubanCategory,
} from '@/lib/douban-categories';
import { Drawer } from './drawer';
import { ConfirmDialog } from './confirm-dialog';
import { Dropdown, type DropdownOption } from './dropdown';
import { Icon } from './icon';
import { ToggleRow } from './settings-shared';
import { useToast } from './toast';

/** 挂到页面主题容器，避免顶栏的 backdrop-filter 限制抽屉的定位。 */
export function DevicePreferencesButton({ className, showLabel, onOpen }: {
  className?: string;
  showLabel?: boolean;
  onOpen?: () => void;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label="设备偏好" title="设备偏好" aria-haspopup="dialog"
        onClick={(event) => {
          setTarget(event.currentTarget.closest<HTMLElement>('.cinema-home') ?? document.body);
          setOpen(true);
          onOpen?.();
        }}
      >
        <Icon name="gear" />
        {showLabel && <span>偏好</span>}
      </button>
      {target && createPortal(
        <Drawer open={open} onClose={() => setOpen(false)} title="设备偏好" mobileFull>
          <DevicePlaybackSettings />
          <RecommendationSettings />
        </Drawer>,
        target
      )}
    </>
  );
}

function RecommendationSettings() {
  const show = useAppStore((s) => s.doubanEnabled && s.recommendSource === 'douban');
  return show ? <div className="mt-6"><DoubanCategoryEditor /></div> : null;
}

export function DevicePlaybackSettings() {
  const store = useAppStore();
  const { toast } = useToast();
  const [clearMarksOpen, setClearMarksOpen] = useState(false);
  const markCount = Object.keys(store.skipMarks).length;
  return (
    <>
      <div className="space-y-4 mt-3">
        <ToggleRow
          label="自动跳过片段"
          description="按播放页的标记跳过片头和中段，遇到片尾结束本集。关闭后可手动跳过。"
          checked={store.autoSkipSegments}
          onChange={(v) => store.updateSettings({ autoSkipSegments: v })}
        />
        <ToggleRow
          label="音量增强"
          description="将点播和直播的音量放大约 1.8 倍。部分跨域直连的直播流不支持增强。"
          checked={store.volumeBoost}
          onChange={(v) => store.updateSettings({ volumeBoost: v })}
        />
        <ToggleRow
          label="底部细进度条"
          description="点播控制栏收起后，仍在画面底部显示播放进度。"
          checked={store.miniProgressBar}
          onChange={(v) => store.updateSettings({ miniProgressBar: v })}
        />
      </div>

      {markCount > 0 && (
        <div className="flex items-center justify-between gap-3 pt-3 mt-3 border-t border-line">
          <div className="min-w-0">
            <div className="text-sm text-content">跳过片段标记</div>
            <div className="text-xs text-faint">已记录 {markCount} 部；在播放页「跳过标记」中设置，可逐剧关闭</div>
          </div>
          <button className="btn-ghost btn-sm shrink-0" onClick={() => setClearMarksOpen(true)}>
            清除全部
          </button>
        </div>
      )}

      <ConfirmDialog
        open={clearMarksOpen}
        danger
        title="清除全部跳过片段？"
        message={`将删除已记录的 ${markCount} 部剧的跳过片段，之后播放不再自动跳过；可重新在播放页标记。`}
        confirmLabel="清除全部"
        onCancel={() => setClearMarksOpen(false)}
        onConfirm={() => {
          store.clearAllSkipMarks();
          setClearMarksOpen(false);
          toast('已清除全部跳过片段标记', 'success');
        }}
      />

    </>
  );
}

/** 自定义栏目的电影/剧集选择：与设置面板其他下拉共用同一套自定义组件 */
const DOUBAN_TYPE_OPTIONS: DropdownOption[] = [
  { value: 'movie', label: '电影' },
  { value: 'tv', label: '剧集' },
];

/**
 * 自定义豆瓣推荐栏目：栏目名 + 电影/剧集 + 豆瓣标签，按列表顺序在首页展示。
 * 留空即沿用内置分类；编辑时允许暂存的空名称/空标签，首页侧会忽略未填完的条目。
 */
export function DoubanCategoryEditor() {
  const categories = useAppStore((s) => s.doubanCategories);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const replace = (next: DoubanCategory[]) => updateSettings({ doubanCategories: next });
  const patchAt = (index: number, patch: Partial<DoubanCategory>) =>
    replace(categories.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const add = () => {
    if (categories.length >= MAX_DOUBAN_CATEGORIES) return;
    replace([
      ...categories,
      {
        id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '新栏目',
        type: 'movie',
        tag: '热门',
      },
    ]);
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    replace(next);
  };

  return (
    <div className="rounded-xl border border-line bg-card/50 p-2.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-content">自定义推荐栏目</p>
          <p className="text-xs text-faint mt-0.5">用于豆瓣「为你推荐」，留空使用内置分类。</p>
        </div>
        <button
          type="button"
          className="btn-ghost btn-sm shrink-0 disabled:opacity-40"
          onClick={add}
          disabled={categories.length >= MAX_DOUBAN_CATEGORIES}
        >
          添加
        </button>
      </div>

      {categories.length === 0 ? (
        <p className="text-xs text-faint">当前使用内置分类（热门 / 华语 / 韩国 / 美剧 …）</p>
      ) : (
        <div className="space-y-1.5">
          {categories.map((c, i) => (
            <div key={c.id} className="flex items-center gap-1 rounded-lg bg-surface/60 p-1">
              <input
                className="input !py-1 !px-2 !rounded-lg text-xs w-20 shrink-0"
                aria-label={`栏目 ${i + 1} 名称`}
                placeholder="栏目名"
                maxLength={DOUBAN_NAME_MAX_LENGTH}
                value={c.name}
                onChange={(e) => patchAt(i, { name: e.target.value })}
              />
              <Dropdown
                value={c.type}
                onChange={(v) => patchAt(i, { type: v === 'tv' ? 'tv' : 'movie' })}
                options={DOUBAN_TYPE_OPTIONS}
                ariaLabel={`栏目 ${i + 1} 类型`}
                className="w-16 shrink-0 [&>button]:!py-1 [&>button]:!px-1.5 [&>button]:!text-xs [&>button]:!rounded-lg"
              />
              <input
                className="input !py-1 !px-2 !rounded-lg text-xs flex-1 min-w-0"
                aria-label={`栏目 ${i + 1} 豆瓣标签`}
                placeholder="豆瓣标签，如 悬疑"
                maxLength={DOUBAN_TAG_MAX_LENGTH}
                value={c.tag}
                onChange={(e) => patchAt(i, { tag: e.target.value })}
              />
              <button
                type="button"
                className="shrink-0 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-content disabled:opacity-30"
                aria-label={`栏目 ${i + 1} 上移`}
                onClick={() => move(i, -1)}
                disabled={i === 0}
              >
                ↑
              </button>
              <button
                type="button"
                className="shrink-0 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-content disabled:opacity-30"
                aria-label={`栏目 ${i + 1} 下移`}
                onClick={() => move(i, 1)}
                disabled={i === categories.length - 1}
              >
                ↓
              </button>
              <button
                type="button"
                className="shrink-0 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                aria-label={`删除栏目 ${i + 1}`}
                onClick={() => replace(categories.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {categories.length > 0 && (
        <button
          type="button"
          className="text-xs text-muted hover:text-content"
          onClick={() => replace([])}
        >
          清空并恢复内置分类
        </button>
      )}
    </div>
  );
}
