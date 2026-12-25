import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRPY_SOURCE_URL } from '@/lib/spider-source';
import type { SearchResponse, SourceConfig, VideoDetail } from '@/lib/types';
import { POST as search } from '../search/route';
import { GET as detail } from './route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function getDetail(source: SourceConfig, id: string) {
  const query = new URLSearchParams({ id, source: JSON.stringify(source) });
  return detail(new Request(`https://local.test/api/detail?${query}`));
}

describe('点播详情', () => {
  it('保留搜索源的鉴权参数和长 ID，无播放地址时从同域详情页读取签名链接', async () => {
    const source = {
      key: 'cms', name: '示例源', url: 'https://203.0.113.10/api.php?ac=list&token=a%2Bb&pg=4&wd=old',
    };
    const id = '629547627293179909';
    const stream = 'https://cdn.example/ep.m3u8?token=abc&exp=1700000000';
    const fetchSpy = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"list":[]}'))
      .mockResolvedValueOnce(new Response(`<p>正片$${stream}</p>`));
    vi.stubGlobal('fetch', fetchSpy);
    const result = await getDetail(source, id);
    expect(await result.json()).toMatchObject({ episodes: [stream] });
    expect(fetchSpy.mock.calls.map(([url]) => String(url))).toEqual([
      `https://203.0.113.10/api.php?ac=videolist&token=a%2Bb&ids=${id}`,
      `https://203.0.113.10/index.php/vod/detail/id/${id}.html`,
    ]);
  });

  it('仅指定的托管模块可以访问本地服务，搜索、详情不跟随跳转且不放宽 T4 校验', async () => {
    const hits: string[] = [];
    const server = createServer((req, res) => {
      const url = new URL(req.url!, 'http://localhost');
      hits.push(url.pathname);
      if (req.headers['x-api-key'] !== 'test-key') return res.writeHead(401).end();
      if (url.searchParams.get('wd') === '跳转') return res.writeHead(302, { location: '/other' }).end();
      if (url.searchParams.has('wd')) return res.end('{"list":[{"vod_id":629547627293179909,"vod_name":"测试片"}]}');
      if (url.searchParams.get('ids') !== '629547627293179909') return res.writeHead(400).end();
      res.end('{"list":[{"vod_name":"测试片","vod_play_url":"正片$opaque-token"}]}');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('测试服务未启动');
      const base = `http://127.0.0.1:${address.port}`;
      vi.stubEnv('DRPY_ENABLED', '1');
      vi.stubEnv('DRPY_API_KEY', 'test-key');
      vi.stubEnv('DRPY_MODULES', 'cctv-public');
      vi.stubEnv('DRPY_BASE_URL', base);
      const source: SourceConfig = { key: 'managed', name: '托管源', type: 'drpy', url: DRPY_SOURCE_URL };
      const query = async (wd: string) => {
        const response = await search(new Request('https://local.test/api/search', {
          method: 'POST', body: JSON.stringify({ wd, sources: [source] }),
        }));
        return await response.json() as SearchResponse;
      };
      const { list } = await query('测试片');
      const video = await (await getDetail(source, list[0].vodId)).json() as VideoDetail;
      expect(video.episodes[0]).toMatch(/^spider:/);
      expect((await query('跳转')).failures[0].error).toContain('托管 Spider 请求失败');
      expect((await getDetail({ ...source, type: 't4', url: base }, list[0].vodId)).status).toBe(400);
      expect(hits).toEqual(Array(3).fill('/api/cctv-public'));
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
});
