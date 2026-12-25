import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshot, catalog } from './testing/catalog-fixture';
import { fetchUpstream } from './fetch-utils';
import { checkUpstreamAllowed } from './ssrf';
import { checkCatalogSchedule, checkSubscriptionSchedule, refreshSourceCatalog } from './source-catalog-sync';
import { readSiteConfig, saveSiteConfig } from './site-config';
import { subscriptionSnapshot } from './managed-subscription';

vi.mock('./fetch-utils', () => ({ fetchUpstream: vi.fn() }));
vi.mock('./ssrf', () => ({
  checkUpstreamAllowed: vi.fn(async () => ({ ok: true })),
  isValidProxyUrl: vi.fn(() => true),
  checkLiveUrlAllowed: vi.fn(async () => ({ ok: true })),
}));

let directory: string;
const raw = catalog.groups.示例[0].url;
const cdn = catalog.groups.示例[1].url;
const sourceUrl = 'https://vod.example.com/api';
const response = () => new Response(JSON.stringify({ sources: [{ name: '示例源', url: sourceUrl }], liveSources: [] }));

beforeEach(async () => {
  vi.clearAllMocks();
  directory = await mkdtemp(path.join(os.tmpdir(), 'libretv-catalog-sync-'));
  vi.stubEnv('DATA_DIR', directory);
  vi.stubEnv('DRPY_ENABLED', '0');
  for (const name of ['DEFAULT_SOURCES', 'DEFAULT_LIVE_SOURCES', 'DEFAULT_SUBSCRIPTIONS']) vi.stubEnv(name, '');
  await writeFile(path.join(directory, 'source-presets.json'), JSON.stringify(snapshot));
  await writeFile(path.join(directory, 'tvbox-catalog.json'), JSON.stringify(catalog));
  vi.mocked(fetchUpstream).mockImplementation(async () => response());
  vi.mocked(checkUpstreamAllowed).mockResolvedValue({ ok: true });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

describe('管理后台独立订阅刷新', () => {
  const day = 86_400_000;
  const now = Date.parse('2026-10-13T05:00:00+08:00');
  const item = {
    name: '订阅', url: 'https://feed.example.com/sub.json', enabled: true,
    refreshDays: 2, syncedAt: now - 2 * day,
    sources: [{ key: 'kept', name: '原名称', url: sourceUrl, enabled: false }],
  };

  it('按保存周期刷新接口目录，保留单源开关，跳过停用、手动和统一目录订阅', async () => {
    const config = await readSiteConfig();
    await saveSiteConfig({ ...config, subscriptions: [
      item, { ...item, url: 'https://manual.example.com', refreshDays: undefined },
      { ...item, url: 'https://disabled.example.com', enabled: false },
      { ...config.subscriptions[0], refreshDays: 1 },
    ] });
    vi.mocked(fetchUpstream).mockImplementation(async () => Response.json([
      { name: '新名称', baseUrl: sourceUrl },
      { name: '未启用', baseUrl: 'https://unused.example.com/api', enabled: false },
    ]));
    await checkSubscriptionSchedule(now - 1);
    expect(fetchUpstream).not.toHaveBeenCalled();
    await checkSubscriptionSchedule(now);
    await checkSubscriptionSchedule(now + 60_000);
    expect(fetchUpstream).toHaveBeenCalledTimes(1);
    expect(fetchUpstream).toHaveBeenCalledWith(item.url, expect.anything());
    const refreshed = await readSiteConfig();
    expect(refreshed.revision).toBe(2);
    expect(refreshed.subscriptions[0]).toMatchObject({
      refreshDays: 2, syncedAt: now, sources: [{ name: '新名称', key: 'kept', enabled: false }],
    });
  });

  it('连续失败按周期限频，三次后暂停并保留旧快照，手动同步成功后恢复', async () => {
    await saveSiteConfig({ ...await readSiteConfig(), subscriptions: [item] });
    vi.mocked(fetchUpstream).mockRejectedValue(new Error('上游不可用'));
    for (const offset of [0, 1, 2, 4, 6]) await checkSubscriptionSchedule(now + offset * day);
    expect(fetchUpstream).toHaveBeenCalledTimes(3);
    const config = await readSiteConfig();
    expect(config.subscriptions[0]).toMatchObject({ ...item, failStreak: 3, failedAt: now + 4 * day });
    config.subscriptions[0] = subscriptionSnapshot(config.subscriptions[0], { sources: item.sources, liveSources: [] }, now + 6 * day);
    await saveSiteConfig(config);
    vi.mocked(fetchUpstream).mockResolvedValueOnce(response());
    await checkSubscriptionSchedule(now + 8 * day);
    const sub = (await readSiteConfig()).subscriptions[0];
    expect(sub.syncedAt).toBe(now + 8 * day);
    expect(sub.failStreak).toBeUndefined();
    expect(sub.refreshDays).toBe(2);
  });

  it('刷新期间管理员删除订阅，迟到的自动快照不覆盖新的配置', async () => {
    await saveSiteConfig({ ...await readSiteConfig(), subscriptions: [item] });
    vi.mocked(fetchUpstream).mockImplementationOnce(async () => {
      await saveSiteConfig({ ...await readSiteConfig(), subscriptions: [] });
      return response();
    });
    await checkSubscriptionSchedule(now);
    expect((await readSiteConfig()).subscriptions).toEqual([]);
  });

  it('环境初始化周期需保存后生效，非法天数无法写入', async () => {
    vi.stubEnv('DEFAULT_SUBSCRIPTIONS', JSON.stringify([{ url: item.url, refreshDays: 10 }]));
    await checkSubscriptionSchedule(now);
    expect(fetchUpstream).not.toHaveBeenCalled();
    const config = await readSiteConfig();
    expect(config.subscriptions[0].refreshDays).toBe(10);
    for (const days of [0, -1, 1.5, 366]) {
      expect(() => saveSiteConfig({ ...config, subscriptions: [{ ...item, refreshDays: days }] })).toThrow('订阅刷新周期');
    }
    await saveSiteConfig(config);
    await checkSubscriptionSchedule(now);
    expect(fetchUpstream).toHaveBeenCalledOnce();
    expect((await readSiteConfig()).subscriptions[0].syncedAt).toBe(now);
  });
});

describe('目录实际刷新流程', () => {
  it('没有私有目录时不发起任何上游请求', async () => {
    await rm(path.join(directory, 'tvbox-catalog.json'));
    await checkCatalogSchedule();
    expect(fetchUpstream).not.toHaveBeenCalled();
  });
  it('每个入口都访问，两个配置地址共同贡献一个接口，源对象只存一份', async () => {
    const result = await refreshSourceCatalog(Date.parse('2026-10-13T05:00:00+08:00'));
    expect(fetchUpstream).toHaveBeenCalledWith(raw, expect.anything());
    expect(fetchUpstream).toHaveBeenCalledWith(cdn, expect.anything());
    expect(fetchUpstream).toHaveBeenCalledTimes(Object.values(catalog.groups).flat().length);
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0].subscriptionUrls).toEqual(expect.arrayContaining([raw, cdn]));
    const saved = JSON.parse(await readFile(path.join(directory, 'source-presets.json'), 'utf8'));
    expect(saved.sources).toHaveLength(2);
    expect(saved.subscriptions.every((s: object) => !('sources' in s) && !('liveSources' in s))).toBe(true);
  });

  it('一个配置失败仍使用另一个配置，新成功源和失败入口的旧源都保留', async () => {
    vi.mocked(fetchUpstream).mockImplementation(async (url) => {
      if (url === raw) throw new Error('连接超时');
      return response();
    });
    const result = await refreshSourceCatalog();
    expect(fetchUpstream).toHaveBeenCalledWith(cdn, expect.anything());
    const source = result.sources.filter((s) => s.url === sourceUrl);
    expect(source).toHaveLength(1);
    expect(source[0].subscriptionUrls).toEqual(expect.arrayContaining([raw, cdn]));
    const report = JSON.parse(await readFile(path.join(directory, 'source-sync-report.json'), 'utf8'));
    expect(report.results.find((r: { url: string }) => r.url === raw)).toMatchObject({ success: false, retained: true, error: '连接超时' });
    expect(report.results.find((r: { url: string }) => r.url === cdn)).toMatchObject({ success: true });
  });

  it('全部失败保留快照原文并写报告，同一调度周期重启后也不重复请求', async () => {
    const original = JSON.stringify(snapshot);
    await writeFile(path.join(directory, 'source-presets.json'), original);
    vi.mocked(fetchUpstream).mockRejectedValue(new Error('网络不可用'));
    const now = Date.parse('2026-10-13T05:00:00+08:00');
    await expect(refreshSourceCatalog(now)).rejects.toThrow('全部订阅刷新失败');
    expect(await readFile(path.join(directory, 'source-presets.json'), 'utf8')).toBe(original);
    const calls = vi.mocked(fetchUpstream).mock.calls.length;
    await checkCatalogSchedule(now + 60_000);
    expect(fetchUpstream).toHaveBeenCalledTimes(calls);
  });

  it('05:00 前不执行，到点执行一次，持久化报告防止重复补跑', async () => {
    const now = Date.parse('2026-10-13T05:00:00+08:00');
    await checkCatalogSchedule(now - 1);
    expect(fetchUpstream).not.toHaveBeenCalled();
    await checkCatalogSchedule(now);
    const calls = vi.mocked(fetchUpstream).mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await checkCatalogSchedule(now + 60_000);
    expect(fetchUpstream).toHaveBeenCalledTimes(calls);
  });
});
