import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { readSourceCatalog, sourceDataPath } from './source-catalog-store';
import { assembleCatalog, includeBuiltinSources, catalogUrl, latestCatalogSlot, nextCatalogSlot, type CatalogSnapshot } from './source-catalog';
import { readCatalogSnapshot } from './source-presets';
import { fetchUpstream } from './fetch-utils';
import { checkUpstreamAllowed } from './ssrf';
import { describeParseStats, parseSubscriptionJson, parseSubscriptionPayload, withSkipped } from './tvbox-parser';
import type { SourceListPayload, SubscriptionParseStats } from './types';
import { DEFAULT_SITE } from './site-config-types';
import { parseSiteConfig } from './site-config-validation';
import { ConfigError, MAX_CONFIG_BYTES, readSiteConfig, saveSiteConfig } from './site-config';
import { fetchSubscription } from './source-list-handler';
import { nextSubscriptionRefresh, subscriptionSnapshot } from './managed-subscription';
import { readTextWithLimit } from './upstream-limits';

export function catalogDataPath(name: string): string {
  return sourceDataPath(name);
}

async function writeJson(target: string, value: unknown) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, target);
  } finally { await rm(temporary, { force: true }); }
}

interface Result {
  name: string; url: string; success: boolean; retained?: boolean; error?: string;
  vodCount?: number; liveCount?: number; stats?: SubscriptionParseStats;
}

/** 复用订阅解析与公网校验；不访问媒体文件，不把解析成功当播放验证。 */
async function fetchFeed(url: string): Promise<SourceListPayload> {
  const response = await fetchUpstream(url, { timeoutMs: 8000, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`订阅地址返回 HTTP ${response.status}`);
  const text = await readTextWithLimit(response, 3 * 1024 * 1024, '订阅内容');
  const parsed = parseSubscriptionPayload(parseSubscriptionJson(text));
  const sources = [];
  for (const source of parsed.sources) {
    if ((await checkUpstreamAllowed(source.url)).ok) {
      const detail = source.detail && (await checkUpstreamAllowed(source.detail)).ok ? source.detail : undefined;
      sources.push({ ...source, detail });
    }
  }
  const liveSources = [];
  for (const source of parsed.liveSources) {
    if ((await checkUpstreamAllowed(source.url)).ok) {
      const epg = source.epg && (await checkUpstreamAllowed(source.epg)).ok ? source.epg : undefined;
      liveSources.push({ ...source, epg });
    }
  }
  const stats = withSkipped(parsed.stats, 'invalidUrl', parsed.sources.length + parsed.liveSources.length - sources.length - liveSources.length);
  if (!sources.length && !liveSources.length) throw new Error(`未导入可用源：${describeParseStats(stats)}`);
  return { sources, liveSources, stats };
}

export async function refreshSourceCatalog(now = Date.now()): Promise<CatalogSnapshot> {
  const catalog = await readSourceCatalog();
  const previous = await readCatalogSnapshot();
  if (!catalog.sourceUrl || !Object.values(catalog.groups).some((items) => items.length)) return previous;
  const unique = new Map<string, { name: string; url: string }>();
  for (const item of Object.values(catalog.groups).flat()) {
    const url = catalogUrl(item.url, 'subscription');
    if (!unique.has(url)) unique.set(url, { name: item.name, url });
  }
  const entries = [...unique.values()];
  const results: Result[] = [];
  const feeds: Parameters<typeof assembleCatalog>[0] = [];
  // 有界并发，按目录顺序组装，避免最快返回者改变源名称。
  for (let index = 0; index < entries.length; index += 4) {
    const batch = await Promise.all(entries.slice(index, index + 4).map(async (entry) => {
      try {
        const payload = await fetchFeed(entry.url);
        return { feed: { ...entry, payload }, result: { ...entry, success: true,
          vodCount: payload.sources.length, liveCount: payload.liveSources.length, stats: payload.stats } as Result };
      } catch (error) {
        const payload = previousPayload(previous, entry.url);
        const old = previous.subscriptions.find((s) => catalogUrl(s.url, 'subscription') === entry.url);
        return { feed: { ...entry, payload, syncedAt: old?.syncedAt }, result: { ...entry, success: false,
          retained: !!payload, error: error instanceof Error ? error.message : String(error) } as Result };
      }
    }));
    for (const item of batch) { feeds.push(item.feed); results.push(item.result); }
  }
  const successful = results.filter((r) => r.success).length;
  const snapshot = includeBuiltinSources(assembleCatalog(feeds, new Date(now).toISOString(), catalog.sourceUrl));
  parseSiteConfig({ version: 1, revision: 0, site: DEFAULT_SITE,
    sources: snapshot.sources, liveSources: snapshot.liveSources, subscriptions: snapshot.subscriptions });
  // 全部拉取失败时只落报告，保留完整旧快照与旧同步时间。
  if (successful) await writeJson(catalogDataPath('source-presets.json'), snapshot);
  await writeJson(catalogDataPath('source-sync-report.json'), {
    attemptedAt: new Date(now).toISOString(), nextRunAt: new Date(nextCatalogSlot(now)).toISOString(),
    total: entries.length, successful, failed: entries.length - successful,
    uniqueVodSources: successful ? snapshot.sources.length : previous.sources.length,
    uniqueLiveSources: successful ? snapshot.liveSources.length : previous.liveSources.length, results,
  });
  if (!successful) throw new Error('全部订阅刷新失败，旧快照已保留，详见 source-sync-report.json');
  return snapshot;
}

function previousPayload(snapshot: CatalogSnapshot, url: string): SourceListPayload | undefined {
  const belongs = (s: { subscriptionUrls: string[] }) => s.subscriptionUrls.includes(url);
  const sources = snapshot.sources.filter(belongs).map(({ subscriptionUrls, ...s }) => { void subscriptionUrls; return s; });
  const liveSources = snapshot.liveSources.filter(belongs).map(({ subscriptionUrls, ...s }) => { void subscriptionUrls; return s; });
  return sources.length || liveSources.length ? { sources, liveSources } : undefined;
}

let timer: ReturnType<typeof setInterval> | undefined;
let running = false;
let failedSlot: number | undefined;
export async function checkCatalogSchedule(now = Date.now()) {
  if (running || failedSlot === latestCatalogSlot(now)) return;
  running = true;
  try {
    const catalog = await readSourceCatalog();
    if (!catalog.sourceUrl || !Object.values(catalog.groups).some((items) => items.length)) return;
    const snapshot = await readCatalogSnapshot();
    let lastAttempt = Date.parse(snapshot.syncedAt);
    try {
      const report = JSON.parse(await readFile(catalogDataPath('source-sync-report.json'), 'utf8'));
      lastAttempt = Math.max(lastAttempt, Date.parse(report.attemptedAt ?? report.syncedAt));
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    if (!Number.isFinite(lastAttempt)) throw new Error('资源目录同步时间无效');
    if (lastAttempt >= latestCatalogSlot(now)) return;
    const updated = await refreshSourceCatalog(now);
    console.info(`[LibreTV] 资源目录已更新：${updated.sources.length} 点播，${updated.liveSources.length} 直播`);
  } catch (error) {
    failedSlot = latestCatalogSlot(now);
    console.error('[LibreTV] 资源目录自动刷新失败：', error);
  } finally { running = false; }
}

let refreshingSubscriptions = false;

/** 普通订阅使用管理员保存的独立周期。未保存的环境预置不自动落盘。 */
export async function checkSubscriptionSchedule(now = Date.now()) {
  if (refreshingSubscriptions) return;
  refreshingSubscriptions = true;
  try {
    const config = await readSiteConfig();
    if (!config.revision) return;
    const due = config.subscriptions.filter((sub) => {
      const next = nextSubscriptionRefresh(sub);
      return next !== undefined && next <= now;
    }).slice(0, 5);
    if (!due.length) return;

    // 单轮最多五条、同时两条。逐条验证快照，异常订阅不阻塞其他订阅刷新。
    for (let index = 0; index < due.length; index += 2) {
      const batch = due.slice(index, index + 2);
      const payloads = await Promise.allSettled(batch.map((sub) => fetchSubscription(sub.url)));
      for (const [i, sub] of batch.entries()) {
        const result = payloads[i];
        const position = config.subscriptions.indexOf(sub);
        try {
          if (result.status === 'rejected') throw result.reason;
          config.subscriptions[position] = subscriptionSnapshot(sub, result.value, now);
          parseSiteConfig(config);
          if (Buffer.byteLength(JSON.stringify(config, null, 2)) > MAX_CONFIG_BYTES) throw new Error('配置内容过大');
        } catch {
          config.subscriptions[position] = { ...sub, failedAt: now, failStreak: (sub.failStreak ?? 0) + 1 };
        }
      }
    }
    // 拉取期间如有管理员保存，旧修订的任务必须让位，下一轮重新判断。
    await saveSiteConfig(config);
  } catch (error) {
    if (error instanceof ConfigError && error.status === 409) return;
    console.error('[MQTV] 订阅自动刷新失败，请检查网站配置与服务器数据目录');
  } finally {
    refreshingSubscriptions = false;
  }
}

export function startCatalogScheduler() {
  if (timer) return;
  console.info(`[LibreTV] 资源目录每四天北京时间 05:00 刷新，下次 ${new Date(nextCatalogSlot(Date.now())).toISOString()}`);
  function tick() {
    void checkCatalogSchedule();
    void checkSubscriptionSchedule();
  }
  tick();
  timer = setInterval(tick, 60_000);
  timer.unref();
}
