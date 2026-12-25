import type { ManagedSubscription } from './site-config-types';
import type { SourceListPayload } from './types';

export const MAX_SYNC_FAILURES = 3;

export function nextSubscriptionRefresh(sub: ManagedSubscription): number | undefined {
  if (!sub.enabled || !sub.refreshDays || (sub.failStreak ?? 0) >= MAX_SYNC_FAILURES) return undefined;
  const last = sub.failedAt ?? sub.syncedAt;
  return last ? last + sub.refreshDays * 86_400_000 : 0;
}

/** 后台手动同步和服务端定时任务按同一规则替换快照，保留管理员对已知地址的选择。 */
export function subscriptionSnapshot(
  sub: ManagedSubscription, payload: SourceListPayload, now = Date.now(),
): ManagedSubscription {
  function update<T extends { url: string }>(items: T[], previous: { url: string; key: string; enabled?: boolean }[] = []) {
    const byUrl = new Map(previous.map((s) => [s.url, s]));
    return items.map((item) => {
      const old = byUrl.get(item.url);
      const catalogKey = 'key' in item && typeof item.key === 'string' && item.key.startsWith('catalog_') ? item.key : undefined;
      const enabled = 'enabled' in item && typeof item.enabled === 'boolean' ? item.enabled : !('type' in item && item.type);
      return { ...item, key: catalogKey ?? old?.key ?? `sub_${crypto.randomUUID()}`, enabled: old?.enabled ?? enabled };
    });
  }
  return {
    ...sub, syncedAt: now, failedAt: undefined, failStreak: undefined,
    sources: update(payload.sources, sub.sources), liveSources: update(payload.liveSources, sub.liveSources),
  };
}
