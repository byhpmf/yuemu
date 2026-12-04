/* eslint-disable react-hooks/exhaustive-deps, no-console */

'use client';

import { Heart, LinkIcon } from 'lucide-react';
import {
  buildSeasonGroups,
  checkEpisodePlayable,
  parseSeasonTitle,
  processImageUrl,
  qualityFromText,
  qualityRank,
} from '@/lib/utils';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

import { isFavorited, toggleFavorite } from '@/lib/db.client';
import { SearchResult } from '@/lib/types';

import PageLayout from '@/components/PageLayout';

function AggregatePageClient() {
  const searchParams = useSearchParams();
  const query = searchParams.get('q')?.trim() || '';
  const title = searchParams.get('title')?.trim() || '';
  const year = searchParams.get('year')?.trim() || '';
  const type = searchParams.get('type')?.trim() || '';

  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceHealth, setSourceHealth] = useState<
    Record<string, { ok: boolean; ms: number; quality?: string }>
  >({});
  const [seasonPool, setSeasonPool] = useState<SearchResult[]>([]);
  const [activeSeason, setActiveSeason] = useState<string | null>(null);
  const [healthChecking, setHealthChecking] = useState(false);
  // 选集相关状态：当前选中的源、是否倒序显示集数、源选择器是否展开
  const [selectedSourceKey, setSelectedSourceKey] = useState<string | null>(
    null
  );
  const [reverseEpisodeOrder, setReverseEpisodeOrder] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [blockAd, setBlockAd] = useState(true);
  useEffect(() => {
    try {
      const v = localStorage.getItem('enable_blockad');
      if (v !== null) setBlockAd(v === 'true');
    } catch {
      // 忽略读取失败
    }
  }, []);
  const toggleBlockAd = () => {
    const next = !blockAd;
    setBlockAd(next);
    try {
      localStorage.setItem('enable_blockad', String(next));
    } catch {
      // 忽略存储失败
    }
  };
  const [castPhotos, setCastPhotos] = useState<Record<string, string>>({});
  const [backdrops, setBackdrops] = useState<string[]>([]);
  const [backdropIdx, setBackdropIdx] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<Set<string>>(new Set());
  const router = useRouter();

  useEffect(() => {
    if (!query) {
      setError('缺少搜索关键词');
      setLoading(false);
      return;
    }

    const fetchData = async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        if (!res.ok) {
          throw new Error('搜索失败');
        }
        const data = await res.json();
        const all: SearchResult[] = data.results || [];
        // 标题比较时忽略所有空白字符，避免源站标题带空格导致匹配失败
        const normTitle = (s: string) => s.replace(/\s+/g, '');
        const matchTitle = (r: SearchResult) =>
          title
            ? normTitle(r.title) === normTitle(title)
            : normTitle(r.title) === normTitle(query);
        const matchYear = (r: SearchResult) => (year ? r.year === year : true);
        const groupByTitleYear = (list: SearchResult[]) => {
          const m = new Map<string, SearchResult[]>();
          list.forEach((r) => {
            const key = `${r.title}-${r.year}`;
            const arr = m.get(key) || [];
            arr.push(r);
            m.set(key, arr);
          });
          return m;
        };
        // 同名同年可能有多组（如动画版与真人版同名不同年）：选源最多的一组，
        // 而不是直接跳去搜索页让用户自己找
        const pickBestGroup = (m: Map<string, SearchResult[]>) => {
          let best: SearchResult[] = [];
          m.forEach((arr) => {
            if (arr.length !== best.length) {
              if (arr.length > best.length) best = arr;
              return;
            }
            const maxEps = (a: SearchResult[]) =>
              Math.max(...a.map((r) => r.episodes.length), 0);
            if (maxEps(arr) > maxEps(best)) best = arr;
          });
          return best;
        };
        let matched = all.filter((r) => {
          if (!matchTitle(r) || !matchYear(r)) {
            return false;
          }
          // 如果还传入了 type，则按 type 精确匹配
          if (type === 'tv' && r.episodes.length === 1) {
            return false;
          }
          if (type === 'movie' && r.episodes.length !== 1) {
            return false;
          }
          return true;
        });
        if (matched.length === 0 && type) {
          // 无匹配，忽略 type 做重新匹配
          matched = all.filter((r) => matchTitle(r) && matchYear(r));
        }
        if (matched.length > 0) {
          setResults(pickBestGroup(groupByTitleYear(matched)));
        }
        // 多季聚合：收集同基础名（去掉第X季/篇名）的全部结果作为季池；
        // 打开的标题本身带季标记时，原搜索词搜不到其他季，再用基础名补搜一次
        const openedBase = parseSeasonTitle(title || query).base;
        const pool: SearchResult[] = [];
        const collectPool = (list: SearchResult[]) => {
          list.forEach((r) => {
            if (parseSeasonTitle(r.title).base === openedBase) pool.push(r);
          });
        };
        collectPool(all);
        if (openedBase && openedBase !== (title || query).replace(/\s+/g, '')) {
          try {
            const res2 = await fetch(
              `/api/search?q=${encodeURIComponent(openedBase)}`
            );
            if (res2.ok) {
              const d2 = await res2.json();
              collectPool(d2.results || []);
            }
          } catch {
            // 补搜失败不影响当前季
          }
        }
        setSeasonPool(pool);
      } catch (e) {
        setError(e instanceof Error ? e.message : '搜索失败');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [query, router]);

  // 多季分组：同基础名的季/篇做成选择器，切换后源与选集跟随该季
  const seasonData = useMemo(
    () => buildSeasonGroups(seasonPool, title || query),
    [seasonPool, title, query]
  );
  const multiSeason = seasonData.groups.length > 1;
  const effectiveSeasonLabel = activeSeason ?? seasonData.defaultLabel;
  const displayResults = useMemo(() => {
    if (!multiSeason) return results;
    const g = seasonData.groups.find((x) => x.label === effectiveSeasonLabel);
    return g ? g.items : results;
  }, [multiSeason, seasonData, effectiveSeasonLabel, results]);
  const switchSeason = (label: string) => {
    setActiveSeason(label);
    setSelectedSourceKey(null);
    setUserPicked(false);
  };

  // 结果出来后，在浏览器端逐个检测每个源第一集是否可播，用于排序与标记
  useEffect(() => {
    if (displayResults.length === 0) return;
    const unique = Array.from(
      new Map(displayResults.map((r) => [r.source, r])).values()
    ).filter((r) => r.episodes && r.episodes.length > 0);
    if (unique.length === 0) return;
    let cancelled = false;
    setHealthChecking(true);
    Promise.all(
      unique.map(async (r) => {
        const res = await checkEpisodePlayable(r.episodes[0]);
        return [r.source, res] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        const map: Record<string, { ok: boolean; ms: number; quality?: string }> = {};
        entries.forEach(([src, val]) => {
          if (val) map[src] = val;
        });
        setSourceHealth(map);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHealthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [displayResults]);

  // 选出信息最完整的字段
  const chooseString = (vals: (string | undefined)[]): string | undefined => {
    return vals.reduce<string | undefined>((best, v) => {
      if (!v) return best;
      if (!best) return v;
      return v.length > best.length ? v : best;
    }, undefined);
  };
  // 出现次数最多的非 0 数字
  const chooseNumber = (vals: (number | undefined)[]): number | undefined => {
    const countMap = new Map<number, number>();
    vals.forEach((v) => {
      if (v !== undefined && v !== 0) {
        countMap.set(v, (countMap.get(v) || 0) + 1);
      }
    });
    let selected: number | undefined = undefined;
    let maxCount = 0;
    countMap.forEach((cnt, num) => {
      if (cnt > maxCount) {
        maxCount = cnt;
        selected = num;
      }
    });
    return selected;
  };

  const aggregatedInfo = {
    title: title || query,
    cover: chooseString(results.map((d) => d.poster)),
    desc: chooseString(results.map((d) => d.desc)),
    type: chooseString(results.map((d) => d.type_name)),
    year: chooseString(results.map((d) => d.year)),
    remarks: chooseString(results.map((d) => d.class)),
    douban_id: chooseNumber(results.map((d) => d.douban_id)),
    actors: chooseString(results.map((d) => d.actors)),
  };

  // 演员名单：从源数据 vod_actor 解析，去重后最多取 24 个
  const actorList = (() => {
    if (!aggregatedInfo.actors) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    aggregatedInfo.actors
      .split(/[,，、/]/)
      .map((n) => n.trim())
      .forEach((n) => {
        if (!n || n === '未知' || n.length > 12 || seen.has(n)) return;
        seen.add(n);
        out.push(n);
      });
    return out.slice(0, 24);
  })();

  // 演员照片：向 /api/cast（TMDB）按片名+年份取演职员照片，匹配不到回退字母头像
  useEffect(() => {
    const t = (aggregatedInfo.title || query || title).trim();
    if (!t || actorList.length === 0) return;
    let cancelled = false;
    const y = aggregatedInfo.year || year;
    fetch(
      `/api/cast?title=${encodeURIComponent(t)}${y ? `&year=${encodeURIComponent(y)}` : ''}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d) {
          // 每次都以本次结果为准（包括空结果），避免跨片残留上一部片的照片/剧照
          setCastPhotos(d.photos || {});
          setBackdrops(Array.isArray(d.backdrops) ? d.backdrops : []);
          setBackdropIdx(0);
          setFailedPhotos(new Set());
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggregatedInfo.title, aggregatedInfo.year, actorList.length > 0]);

  // 剧照轮播：多张时每 5.5 秒淡入下一张
  useEffect(() => {
    if (backdrops.length < 2) return;
    const timer = setInterval(
      () => setBackdropIdx((i) => (i + 1) % backdrops.length),
      5500
    );
    return () => clearInterval(timer);
  }, [backdrops.length]);

  // 首页卡片带过来的豆瓣评分（无则不显示评分行）
  const rateParam = searchParams.get('rate') || '';
  const showRate =
    rateParam !== '' && rateParam !== '0' && rateParam !== '0.0';

  const infoReady = Boolean(
    aggregatedInfo.cover ||
      aggregatedInfo.desc ||
      aggregatedInfo.type ||
      aggregatedInfo.year ||
      aggregatedInfo.remarks
  );

  const uniqueSources = Array.from(
    new Map(displayResults.map((r) => [r.source, r])).values()
  );

  // 按可播性排序：确认可播（按响应快慢）在前，无法确认的居中，明确失败的在后
  const sortedSources = [...uniqueSources].sort((a, b) => {
    const ha = sourceHealth[a.source];
    const hb = sourceHealth[b.source];
    const rank = (h?: { ok: boolean; ms: number }) =>
      h ? (h.ok ? 0 : 2) : 1;
    const ra = rank(ha);
    const rb = rank(hb);
    if (ra !== rb) return ra - rb;
    // 同档内清晰度高的靠前（实测优先，其次备注推断），同清晰度再比速度
    const qa = qualityRank(ha?.quality ?? qualityFromText(a.remarks, a.title));
    const qb = qualityRank(hb?.quality ?? qualityFromText(b.remarks, b.title));
    if (qa !== qb) return qb - qa;
    if (ra === 0 && ha && hb) return ha.ms - hb.ms;
    return 0;
  });

  // 确认不可播的源直接隐藏；若全部被确认不可播则不过滤（避免列表为空）
  const playableSources = sortedSources.filter(
    (s) => sourceHealth[s.source]?.ok !== false
  );
  const visibleSources =
    playableSources.length > 0 ? playableSources : sortedSources;

  // 是否为剧集（任一源多于 1 集）：剧集先选源再选集，电影直接点源播放
  const isSeries = uniqueSources.some((s) => s.episodes.length > 1);
  const selectedSrc =
    visibleSources.find((s) => s.source === selectedSourceKey) || null;

  // 收藏状态跟随当前选中的源
  useEffect(() => {
    if (!selectedSrc) {
      setFavorited(false);
      return;
    }
    let cancelled = false;
    isFavorited(selectedSrc.source, selectedSrc.id).then((f) => {
      if (!cancelled) setFavorited(f);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedSrc]);

  const handleToggleFavorite = async () => {
    if (!selectedSrc) return;
    try {
      const newState = await toggleFavorite(selectedSrc.source, selectedSrc.id, {
        title: selectedSrc.title,
        source_name: selectedSrc.source_name,
        year: selectedSrc.year || '',
        cover: aggregatedInfo.cover || '',
        total_episodes: selectedSrc.episodes.length || 1,
        save_time: Date.now(),
      });
      setFavorited(newState);
    } catch (err) {
      console.error('切换收藏失败:', err);
    }
  };

  // 自动选源：用户没手动选过时，始终跟随检测结果——
  // 有确认可播的源就选其中最快的，没有则先用排序后的第一个
  const [userPicked, setUserPicked] = useState(false);
  useEffect(() => {
    if (visibleSources.length === 0 || userPicked) return;
    const firstPlayable = visibleSources.find(
      (s) => sourceHealth[s.source]?.ok
    );
    const target = firstPlayable || visibleSources[0];
    if (target.source !== selectedSourceKey) {
      setSelectedSourceKey(target.source);
    }
  }, [visibleSources, sourceHealth, selectedSourceKey, userPicked]);

  // 详情映射，便于快速获取每个源的集数
  const sourceDetailMap = new Map(displayResults.map((d) => [d.source, d]));

  return (
    <PageLayout activePath='/aggregate'>
      <div className='flex flex-col min-h-full px-2 sm:px-10 pt-4 sm:pt-8 pb-[calc(3.5rem+env(safe-area-inset-bottom))] overflow-visible'>
        {loading ? (
          <div className='flex items-center justify-center min-h-[60vh]'>
            <div className='animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500'></div>
          </div>
        ) : error ? (
          <div className='flex items-center justify-center min-h-[60vh]'>
            <div className='text-red-500 text-center'>
              <div className='text-lg font-semibold mb-2'>加载失败</div>
              <div className='text-sm'>{error}</div>
            </div>
          </div>
        ) : !infoReady ? (
          <div className='flex items-center justify-center min-h-[60vh]'>
            <div className='text-gray-500 text-center'>
              <div className='text-lg font-semibold mb-2'>未找到匹配结果</div>
            </div>
          </div>
        ) : (
          <div className='max-w-[95%] mx-auto'>
            {/* 头图区：海报虚化作背景，向下渐隐融入页面 */}
            <div className='relative overflow-hidden rounded-[1.75rem] ring-1 ring-black/5 dark:ring-white/10 shadow-xl mb-5'>
              <div className='absolute inset-0 [mask-image:linear-gradient(to_bottom,black_52%,transparent_99%)]'>
                {backdrops.length > 0 ? (
                  <>
                    {backdrops.map((url, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={url}
                        src={url}
                        alt=''
                        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                          i === backdropIdx ? 'opacity-100' : 'opacity-0'
                        }`}
                        loading={i === 0 ? 'eager' : 'lazy'}
                      />
                    ))}
                    <div className='absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/30' />
                  </>
                ) : (
                  <img
                    src={
                      processImageUrl(aggregatedInfo.cover) ||
                      '/images/placeholder.png'
                    }
                    alt=''
                    className='w-full h-full object-cover scale-125 blur-2xl opacity-70 dark:opacity-50'
                  />
                )}
              </div>
              <div className='relative px-4 pt-4 pb-10 sm:px-8 sm:pt-6 sm:pb-12 flex flex-col items-center'>
                {/* 返回按钮 */}
                <button
                  onClick={() => {
                    window.history.back();
                  }}
                  className='absolute top-3 left-3 w-10 h-10 rounded-full bg-white/25 dark:bg-black/25 backdrop-blur-md flex items-center justify-center text-white shadow-lg active:scale-95 transition-transform'
                  aria-label='返回'
                >
                  <svg
                    className='h-5 w-5'
                    viewBox='0 0 24 24'
                    fill='none'
                    xmlns='http://www.w3.org/2000/svg'
                  >
                    <path
                      d='M15 19l-7-7 7-7'
                      stroke='currentColor'
                      strokeWidth='2.2'
                      strokeLinecap='round'
                      strokeLinejoin='round'
                    />
                  </svg>
                </button>
                {/* 海报：有剧照时不显示（剧照已是主视觉），无剧照时保留 */}
                {backdrops.length === 0 && (
                <div className='w-24 sm:w-32 rounded-2xl overflow-hidden shadow-2xl ring-1 ring-white/40 mt-6'>
                  <Image
                    src={
                      processImageUrl(aggregatedInfo.cover) ||
                      '/images/placeholder.png'
                    }
                    alt={aggregatedInfo.title}
                    width={256}
                    height={384}
                    className='w-full object-cover'
                    style={{ aspectRatio: '2/3' }}
                    priority
                    unoptimized
                  />
                </div>
                )}
                {/* 标题与元信息 */}
                <h1 className={`${backdrops.length === 0 ? 'mt-4' : 'mt-16 sm:mt-24'} text-2xl sm:text-3xl font-bold text-white text-center tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] flex items-center gap-2`}>
                  {aggregatedInfo.title}
                  {aggregatedInfo.douban_id && (
                    <a
                      href={`https://movie.douban.com/subject/${aggregatedInfo.douban_id}/`}
                      target='_blank'
                      rel='noopener noreferrer'
                      onClick={(e) => e.stopPropagation()}
                      className='text-white/85'
                    >
                      <LinkIcon className='w-4 h-4' strokeWidth={2} />
                    </a>
                  )}
                </h1>
                <div className='mt-2 text-[13px] sm:text-sm text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)] text-center'>
                  {[
                    aggregatedInfo.year,
                    aggregatedInfo.type,
                    aggregatedInfo.remarks,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            {selectedSrc && (
              <>
                {/* 播放行：白色大胶囊 + 收藏按钮 */}
                <div className='flex items-center justify-center gap-3 mb-7'>
                <a
                  href={
                    isSeries
                      ? `/play?source=${selectedSrc.source}&id=${selectedSrc.id}&index=1&position=0&title=${encodeURIComponent(selectedSrc.title)}${selectedSrc.year ? `&year=${selectedSrc.year}` : ''}&from=aggregate`
                      : `/play?source=${selectedSrc.source}&id=${selectedSrc.id}&title=${encodeURIComponent(selectedSrc.title)}${selectedSrc.year ? `&year=${selectedSrc.year}` : ''}&from=aggregate`
                  }
                  className='flex items-center justify-center gap-2.5 h-10 px-6 min-w-44 sm:min-w-56 rounded-full bg-white dark:bg-white text-gray-900 shadow-lg shadow-black/5 ring-1 ring-black/5 active:scale-[0.99] transition-transform'
                >
                  <span className='w-0 h-0 border-t-[6px] border-t-transparent border-l-[10px] border-l-gray-900 border-b-[6px] border-b-transparent' />
                  <span className='flex flex-col items-start leading-tight'>
                    <span className='text-sm font-semibold'>播放</span>
                    <span
                      className={`text-[11px] text-gray-500 ${
                        healthChecking && !userPicked ? 'animate-pulse' : ''
                      }`}
                    >
                      {isSeries ? '第 1 集 · ' : ''}
                      {healthChecking && !userPicked
                        ? '检测中…'
                        : selectedSrc.source_name}
                    </span>
                  </span>
                </a>
                <button
                  onClick={handleToggleFavorite}
                  className='shrink-0 w-10 h-10 rounded-full bg-white/70 dark:bg-white/10 backdrop-blur ring-1 ring-black/5 dark:ring-white/10 shadow-md flex items-center justify-center active:scale-95 transition-transform'
                  aria-label='收藏'
                >
                  <Heart
                    className={`w-5 h-5 transition-colors ${
                      favorited
                        ? 'fill-red-500 text-red-500'
                        : 'text-gray-500 dark:text-gray-300'
                    }`}
                  />
                </button>
                <button
                  onClick={toggleBlockAd}
                  className='shrink-0 w-12 h-10 rounded-full bg-white/70 dark:bg-white/10 backdrop-blur ring-1 ring-black/5 dark:ring-white/10 shadow-md flex items-center justify-center active:scale-95 transition-transform'
                  aria-label='去广告开关'
                  title={blockAd ? '去广告：开' : '去广告：关'}
                >
                  <span
                    className={`relative block w-8 h-[18px] rounded-full transition-colors ${
                      blockAd ? 'bg-green-500' : 'bg-gray-400/70'
                    }`}
                  >
                    <span
                      className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-all ${
                        blockAd ? 'left-[16px]' : 'left-[2px]'
                      }`}
                    />
                  </span>
                </button>
                </div>

                {/* 剧情简介 */}
                {aggregatedInfo.desc && (
                  <div className='mb-7'>
                    <div className='text-lg font-semibold mb-2'>剧情简介</div>
                    <p
                      className={`text-[15px] leading-relaxed text-gray-700 dark:text-gray-300 ${
                        descExpanded ? '' : 'line-clamp-4'
                      }`}
                    >
                      {aggregatedInfo.desc}
                    </p>
                    {aggregatedInfo.desc.length > 110 && (
                      <button
                        onClick={() => setDescExpanded((v) => !v)}
                        className='mt-1.5 text-sm text-green-600 dark:text-green-400'
                      >
                        {descExpanded ? '收起' : '展开全部'}
                      </button>
                    )}
                    {/* 评分 */}
                    {showRate && (
                      <div className='mt-4 flex items-center gap-2.5'>
                        <span className='w-6 h-6 rounded-md bg-[#00b51d] text-white text-[13px] font-bold flex items-center justify-center'>
                          豆
                        </span>
                        <span className='text-sm text-gray-500 dark:text-gray-400'>
                          豆瓣评分
                        </span>
                        <span className='text-xl font-bold text-gray-800 dark:text-gray-100'>
                          {rateParam}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* 季度选择：有多季/多篇时出现，切换后源与选集跟随 */}
                {multiSeason && (
                  <div className='mb-7'>
                    <div className='text-lg font-semibold mb-3'>季度</div>
                    <div className='flex gap-2 overflow-x-auto scrollbar-hide -mx-2 px-2 -my-1 py-1'>
                      {seasonData.groups.map((g) => {
                        const active = g.label === effectiveSeasonLabel;
                        const maxEps = Math.max(
                          ...g.items.map((r) => r.episodes.length),
                          0
                        );
                        return (
                          <button
                            key={g.label}
                            onClick={() => switchSeason(g.label)}
                            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-all active:scale-[0.97] ${
                              active
                                ? 'bg-green-500 text-white shadow-lg shadow-green-500/20'
                                : 'bg-white/70 dark:bg-white/10 text-gray-700 dark:text-gray-200 ring-1 ring-black/5 dark:ring-white/10'
                            }`}
                          >
                            {g.label}
                            {maxEps > 1 && (
                              <span
                                className={`ml-1.5 text-xs ${
                                  active ? 'text-white/80' : 'text-gray-400'
                                }`}
                              >
                                {maxEps}集
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 播放资源：横滑卡片，点选即切换下方选集与播放按钮的源 */}
                <div className='mb-7'>
                  <div className='flex items-baseline gap-2 mb-3'>
                    <div className='text-lg font-semibold'>播放资源</div>
                    <div className='text-sm text-gray-400'>
                      共 {visibleSources.length} 个
                    </div>
                  </div>
                  <div className='flex gap-3 overflow-x-auto scrollbar-hide -mx-2 px-2 -my-2 py-2'>
                    {visibleSources.map((src) => {
                      const h = sourceHealth[src.source];
                      const q =
                        h?.quality ?? qualityFromText(src.remarks, src.title);
                      const active = src.source === selectedSrc.source;
                      return (
                        <button
                          key={src.source}
                          onClick={() => {
                            setUserPicked(true);
                            setSelectedSourceKey(src.source);
                          }}
                          className={`relative shrink-0 w-40 rounded-3xl p-3.5 text-left backdrop-blur transition-all active:scale-[0.98] ${
                            active
                              ? 'bg-green-500/15 ring-2 ring-green-500 shadow-lg shadow-green-500/10'
                              : 'bg-white/70 dark:bg-white/10 ring-1 ring-black/5 dark:ring-white/10 shadow-sm'
                          }`}
                        >
                          <div className='font-semibold text-[15px] text-gray-800 dark:text-gray-100 truncate pr-5'>
                            {src.source_name}
                          </div>
                          <div className='mt-1.5 text-xs text-gray-500 dark:text-gray-400'>
                            {src.episodes.length}集
                            {q ? (
                              <span
                                className={
                                  q === '4K'
                                    ? 'text-amber-500 font-semibold'
                                    : 'text-sky-500 dark:text-sky-300'
                                }
                              >
                                {' '}
                                · {q}
                              </span>
                            ) : null}
                          </div>
                          <div className='mt-0.5 text-xs'>
                            {h ? (
                              h.ok ? (
                                <span className='text-green-600 dark:text-green-400'>
                                  可播 {(h.ms / 1000).toFixed(1)}s
                                </span>
                              ) : (
                                <span className='text-red-400'>不可播</span>
                              )
                            ) : healthChecking ? (
                              <span className='text-gray-400'>检测中…</span>
                            ) : (
                              <span className='text-gray-400'>未检测</span>
                            )}
                          </div>
                          {active && (
                            <span className='absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-green-500 text-white text-[11px] flex items-center justify-center shadow'>
                              ✓
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 选集 */}
                {isSeries && selectedSrc.episodes.length > 1 && (
                  <div className='mb-7'>
                    <div className='flex items-center gap-2 mb-3'>
                      <div className='text-lg font-semibold'>选集</div>
                      <div className='text-sm text-gray-400'>
                        {selectedSrc.source_name} · 共{' '}
                        {selectedSrc.episodes.length} 集
                      </div>
                      <span
                        onClick={() =>
                          setReverseEpisodeOrder((prev) => !prev)
                        }
                        className={`ml-auto text-sm cursor-pointer select-none whitespace-nowrap transition-colors ${
                          reverseEpisodeOrder
                            ? 'text-green-500'
                            : 'text-gray-400 hover:text-gray-500'
                        }`}
                      >
                        倒序
                      </span>
                    </div>
                    <div className='grid grid-cols-5 gap-2 sm:grid-cols-[repeat(auto-fill,_minmax(6rem,_6rem))] sm:gap-3 justify-start'>
                      {(reverseEpisodeOrder
                        ? Array.from(
                            { length: selectedSrc.episodes.length },
                            (_, i) => i
                          ).reverse()
                        : Array.from(
                            { length: selectedSrc.episodes.length },
                            (_, i) => i
                          )
                      ).map((idx) => (
                        <a
                          key={idx}
                          href={`/play?source=${selectedSrc.source}&id=${selectedSrc.id}&index=${idx + 1}&position=0&title=${encodeURIComponent(selectedSrc.title)}${selectedSrc.year ? `&year=${selectedSrc.year}` : ''}&from=aggregate`}
                          className='bg-white/70 dark:bg-white/10 ring-1 ring-black/5 dark:ring-white/10 hover:bg-green-500 hover:text-white dark:hover:bg-green-600 text-gray-700 dark:text-gray-200 py-2.5 rounded-xl transition-colors text-[15px] font-medium text-center shadow-sm'
                        >
                          {idx + 1}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* 演员 */}
                {actorList.length > 0 && (
                  <div className='mb-2'>
                    <div className='text-lg font-semibold mb-3'>演员</div>
                    <div className='flex gap-4 overflow-x-auto pb-2 -mx-2 px-2 scrollbar-hide'>
                      {actorList.map((name) => (
                        <div
                          key={name}
                          className='flex flex-col items-center shrink-0 w-16'
                        >
                          <div className='relative w-14 h-14 rounded-full overflow-hidden bg-gradient-to-br from-gray-300/80 to-gray-400/60 dark:from-gray-600 dark:to-gray-700 flex items-center justify-center text-lg font-medium text-white shadow-inner'>
                            {name.charAt(0)}
                            {(() => {
                              const photo =
                                castPhotos[
                                  name.replace(/[\s·•・.、,，]/g, '').toLowerCase()
                                ];
                              if (!photo || failedPhotos.has(name)) return null;
                              return (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={photo}
                                  alt={name}
                                  className='absolute inset-0 w-full h-full object-cover'
                                  loading='lazy'
                                  onError={() =>
                                    setFailedPhotos((prev) => {
                                      const next = new Set(prev);
                                      next.add(name);
                                      return next;
                                    })
                                  }
                                />
                              );
                            })()}
                          </div>
                          <div className='mt-1.5 text-xs text-gray-600 dark:text-gray-300 w-full text-center truncate'>
                            {name}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </PageLayout>
  );
}

export default function AggregatePage() {
  return (
    <Suspense>
      <AggregatePageClient />
    </Suspense>
  );
}
