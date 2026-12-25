import { NextResponse } from 'next/server';
import { checkLiveUrlAllowed, checkUpstreamAllowed, isValidProxyUrl } from '@/lib/ssrf';
import { fetchUpstream } from '@/lib/fetch-utils';
import { describeParseStats, parseSubscriptionJson, parseSubscriptionPayload, withSkipped } from '@/lib/tvbox-parser';
import type { SourceListPayload } from '@/lib/types';
import { getSourcePresets, readCatalogSnapshot } from './source-presets';
import { readTextWithLimit } from './upstream-limits';

class SubscriptionError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** 手动与定时同步共用相同的解析和地址校验，兼容 LibreTV、TVBox 和接口目录。 */
export async function fetchSubscription(target: string): Promise<SourceListPayload> {
  if (!/^https?:\/\//.test(target)) throw new SubscriptionError('无效的订阅地址');
  const verdict = await checkUpstreamAllowed(target);
  if (!verdict.ok) throw new SubscriptionError(verdict.reason, 403);

  // 目录地址对应本地自动刷新快照；网页本身并非 TVBOX JSON。
  const catalog = await readCatalogSnapshot();
  if (target === catalog.catalogSource) {
    const [preset] = await getSourcePresets();
    return { name: preset.name, sources: preset.sources ?? [], liveSources: preset.liveSources ?? [] };
  }

  const res = await fetchUpstream(target, { timeoutMs: 8000, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new SubscriptionError(`订阅地址返回 HTTP ${res.status}`, 502);
  const text = await readTextWithLimit(res, 3 * 1024 * 1024, '订阅内容');
  let parsed;
  try {
    parsed = parseSubscriptionPayload(parseSubscriptionJson(text));
  } catch (err) {
    throw new SubscriptionError(err instanceof Error ? err.message : '订阅内容格式不正确');
  }

  // 点播源：拒绝非公网地址（DNS 层校验在搜索/详情请求时另有兜底）
  const sources = parsed.sources.filter((s) => isValidProxyUrl(s.url));

  // 直播源：按直播策略校验，EPG 地址非法时丢弃该字段而非整条源
  const checkedLive = await Promise.all(
    parsed.liveSources.map(async (s) => {
      if (!(await checkLiveUrlAllowed(s.url)).ok) return null;
      if (s.epg && !(await checkLiveUrlAllowed(s.epg)).ok) return { ...s, epg: undefined };
      return s;
    })
  );
  const liveSources = checkedLive.filter((s): s is NonNullable<typeof s> => s !== null);

  // 被服务端校验拦下的条目也计入统计，用户能看清「配置里有 N 条却只导入 M 条」的原因
  const dropped = parsed.sources.length - sources.length + (parsed.liveSources.length - liveSources.length);
  const stats = withSkipped(parsed.stats, 'invalidUrl', dropped);

  if (sources.length === 0 && liveSources.length === 0) {
    const detail = describeParseStats(stats);
    throw new SubscriptionError(detail ? `订阅未导入任何可用源：${detail}` : '订阅内容为空');
  }
  return { name: parsed.name, sources, liveSources, stats };
}

export async function handleSourceListRequest(req: Request) {
  const target = (new URL(req.url).searchParams.get('url') || '').trim();
  try {
    return NextResponse.json(await fetchSubscription(target));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '订阅拉取失败' },
      { status: err instanceof SubscriptionError ? err.status : 502 }
    );
  }
}
