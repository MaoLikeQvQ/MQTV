import { expect, it } from 'vitest';
import { CCTV_SOURCE_URL } from '@/lib/cctv-source';
import { resolveQualityProbe } from './use-quality-probe';

const target = {
  sourceKey: 'test', sourceUrl: 'https://example.com/api', vodId: '1',
};
const source = {
  key: target.sourceKey, name: '测试源', url: target.sourceUrl, detail: 'https://example.com',
};

it('普通 CMS 画质探测携带详情地址，不截断长 ID', () => {
  const id = '1'.repeat(100);
  expect(resolveQualityProbe({ ...target, vodId: id }, [source])).toEqual({ source, id });
  expect(resolveQualityProbe({ ...target, vodId: '1/2' })).toBeUndefined();
  expect(resolveQualityProbe({ ...target, vodId: '1'.repeat(12001) })).toBeUndefined();
});

it('央视、T4 和 drpy 不参与 CMS 探测，缺失源配置时也不降级为普通源', () => {
  expect(resolveQualityProbe({ ...target, sourceUrl: CCTV_SOURCE_URL })).toBeUndefined();
  expect(resolveQualityProbe(target, [{ ...source, url: CCTV_SOURCE_URL }])).toBeUndefined();
  for (const type of ['t4', 'drpy'] as const) {
    expect(resolveQualityProbe({ ...target, sourceType: type })).toBeUndefined();
    expect(resolveQualityProbe(target, [{ ...source, type }])).toBeUndefined();
  }
});
