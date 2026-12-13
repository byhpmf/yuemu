'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useEffect, useRef, useState } from 'react';

import { Check, ChevronDown } from 'lucide-react';

import { DoubanItem, DoubanResult } from '@/lib/types';
import { useWallStyle } from '@/lib/wall-style';

import DemoCard from '@/components/DemoCard';
import PageLayout from '@/components/PageLayout';

// 可切换栏目（与首页磁贴一致）
const DOUBAN_CATEGORIES: { key: string; title: string; type: string; tag: string }[] = [
  { key: 'hot-movies', title: '热门电影', type: 'movie', tag: '热门' },
  { key: 'hot-tv', title: '热门剧集', type: 'tv', tag: '热门' },
  { key: 'top250', title: '豆瓣 Top250', type: 'movie', tag: 'top250' },
  { key: 'variety', title: '综艺', type: 'tv', tag: '综艺' },
  { key: 'us-tv', title: '美剧', type: 'tv', tag: '美剧' },
  { key: 'kr-tv', title: '韩剧', type: 'tv', tag: '韩剧' },
  { key: 'jp-tv', title: '日剧', type: 'tv', tag: '日剧' },
  { key: 'jp-anime', title: '日漫', type: 'tv', tag: '日本动画' },
];

function DoubanPageClient() {
  const wallRounded = useWallStyle() === 'rounded';
  const searchParams = useSearchParams();
  const router = useRouter();
  const [catOpen, setCatOpen] = useState(false);
  const [doubanData, setDoubanData] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadingRef = useRef<HTMLDivElement>(null);
  // 请求代次：切换分类后，旧分类的在途请求一律作废，防止旧数据覆盖新分类
  const reqGenRef = useRef(0);

  const type = searchParams.get('type');
  const tag = searchParams.get('tag');

  // 生成骨架屏数据
  const skeletonData = Array.from({ length: 25 }, (_, index) => index);

  useEffect(() => {
    if (!type || !tag) {
      setError('缺少必要参数: type 或 tag');
      setLoading(false);
      return;
    }

    // 重置页面状态
    setDoubanData([]);
    setCurrentPage(0);
    setHasMore(true);
    setError(null);
    setIsLoadingMore(false);

    const gen = ++reqGenRef.current;
    // 立即加载第一页数据；失败自动重试一次（豆瓣上游慢/手机网络抖动常见）
    const loadInitialData = async () => {
      setLoading(true);
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(
            `/api/douban?type=${type}&tag=${encodeURIComponent(
              tag
            )}&pageSize=25&pageStart=0&v=2`
          );

          if (!response.ok) {
            throw new Error('获取豆瓣数据失败');
          }

          const data: DoubanResult = await response.json();
          if (gen !== reqGenRef.current) return;

          if (data.code === 200) {
            setDoubanData(data.list);
            setHasMore(data.list.length === 25);
            setLoading(false);
            return;
          }
          throw new Error(data.message || '获取数据失败');
        } catch (err) {
          if (gen !== reqGenRef.current) return;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1200));
            if (gen !== reqGenRef.current) return;
            continue;
          }
          setError(err instanceof Error ? err.message : '获取豆瓣数据失败');
          setLoading(false);
        }
      }
    };

    loadInitialData();
  }, [type, tag]);

  // 单独处理 currentPage 变化（加载更多）
  useEffect(() => {
    if (currentPage > 0 && type && tag) {
      const gen = reqGenRef.current;
      const fetchMoreData = async () => {
        try {
          setIsLoadingMore(true);

          const response = await fetch(
            `/api/douban?type=${type}&tag=${encodeURIComponent(
              tag
            )}&pageSize=25&pageStart=${currentPage * 25}&v=2`
          );

          if (!response.ok) {
            throw new Error('获取豆瓣数据失败');
          }

          const data: DoubanResult = await response.json();
          if (gen !== reqGenRef.current) return;

          if (data.code === 200) {
            setDoubanData((prev) => [...prev, ...data.list]);
            setHasMore(data.list.length === 25);
          } else {
            throw new Error(data.message || '获取数据失败');
          }
        } catch {
          // 翻页失败保留已加载内容，只停止继续加载，不整页报错
          if (gen === reqGenRef.current) setHasMore(false);
        } finally {
          if (gen === reqGenRef.current) setIsLoadingMore(false);
        }
      };

      fetchMoreData();
    }
  }, [currentPage, type, tag]);

  // 设置滚动监听
  useEffect(() => {
    // 如果没有更多数据或正在加载，则不设置监听
    if (!hasMore || isLoadingMore || loading) {
      return;
    }

    // 确保 loadingRef 存在
    if (!loadingRef.current) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          setCurrentPage((prev) => prev + 1);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(loadingRef.current);
    observerRef.current = observer;

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [hasMore, isLoadingMore, loading]);

  const getPageTitle = () => {
    // 优先使用 URL 中的 title 参数
    const titleParam = searchParams.get('title');
    if (titleParam) {
      return titleParam;
    }

    // 如果 title 参数不存在，根据 type 和 tag 拼接
    if (!type || !tag) return '豆瓣内容';

    const typeText = type === 'movie' ? '电影' : '电视剧';
    const tagText = tag === 'top250' ? 'Top250' : tag;

    return `${typeText} - ${tagText}`;
  };

  const getActivePath = () => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (tag) params.set('tag', tag);
    const titleParam = searchParams.get('title');
    if (titleParam) params.set('title', titleParam);

    const queryString = params.toString();
    const activePath = `/douban${queryString ? `?${queryString}` : ''}`;
    return activePath;
  };

  return (
    <PageLayout activePath={getActivePath()}>
      <div className={`${wallRounded ? 'px-2' : 'px-0'} sm:px-10 py-3 sm:py-6 overflow-visible`}>
        {/* 栏目名：右上角小字，点击可切换到其它栏目 */}
        <div className={`relative mb-3 flex justify-end ${wallRounded ? '' : 'px-2'} sm:px-0`}>
          <button
            onClick={() => setCatOpen((o) => !o)}
            className='flex items-center gap-1 text-sm font-medium text-gray-500 dark:text-gray-400 active:scale-95 transition-transform'
            aria-label='切换栏目'
          >
            {getPageTitle()}
            <ChevronDown
              className={`w-4 h-4 transition-transform ${catOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {catOpen && (
            <>
              <div
                className='fixed inset-0 z-30'
                onClick={() => setCatOpen(false)}
              />
              <div className='absolute right-0 top-full z-40 mt-2 w-44 overflow-hidden rounded-2xl bg-white py-1.5 shadow-2xl ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10'>
                {DOUBAN_CATEGORIES.map((c) => {
                  const active = c.type === type && c.tag === tag;
                  return (
                    <button
                      key={c.key}
                      onClick={() => {
                        setCatOpen(false);
                        router.push(
                          `/douban?type=${c.type}&tag=${encodeURIComponent(
                            c.tag
                          )}&title=${encodeURIComponent(c.title)}`
                        );
                      }}
                      className={`flex w-full items-center justify-between px-4 py-2.5 text-sm transition-colors ${
                        active
                          ? 'font-semibold text-green-600 dark:text-green-400'
                          : 'text-gray-700 hover:bg-black/5 dark:text-gray-200 dark:hover:bg-white/10'
                      }`}
                    >
                      {c.title}
                      {active && <Check className='w-4 h-4' />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* 内容展示区域 */}
        <div className={`${wallRounded ? 'max-w-[95%] mx-auto' : 'sm:max-w-[95%] sm:mx-auto'} overflow-visible`}>
          {error ? (
            <div className='flex justify-center items-center h-40'>
              <div className='text-red-500 text-center'>
                <div className='text-lg font-semibold mb-2'>加载失败</div>
                <div className='text-sm'>{error}</div>
              </div>
            </div>
          ) : (
            <>
              {/* 内容网格 */}
              <div className={`grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 ${wallRounded ? 'gap-2' : 'gap-0'} [grid-auto-flow:dense]`}>
                {loading
                  ? // 骨架屏：与海报墙同形的占位块
                    skeletonData.map((index) => (
                      <div
                        key={index}
                        className={`${wallRounded ? 'rounded-xl' : ''} bg-gray-200/80 animate-pulse dark:bg-gray-800 ${
                          index === 0
                            ? 'col-span-full aspect-[2/1] w-full'
                            : 'aspect-[2/3] w-full'
                        }`}
                      />
                    ))
                  : // 海报墙：第一张整行横幅，其余大小混排紧密相连
                    doubanData.map((item, index) => (
                      <DemoCard
                        key={`${item.title}-${index}`}
                        id={item.id}
                        title={item.title}
                        poster={item.poster}
                        rate={item.rate}
                        type={type || 'movie'}
                        variant='wall'
                        full={index === 0}
                        wide={index !== 0 && index % 7 === 4}
                      />
                    ))}
              </div>

              {/* 加载更多指示器 */}
              {hasMore && !loading && (
                <div
                  ref={(el) => {
                    if (el && el.offsetParent !== null) {
                      (
                        loadingRef as React.MutableRefObject<HTMLDivElement | null>
                      ).current = el;
                    }
                  }}
                  className='flex justify-center mt-12 py-8'
                >
                  {isLoadingMore && (
                    <div className='flex items-center gap-2'>
                      <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-green-500'></div>
                      <span className='text-gray-600'>加载中...</span>
                    </div>
                  )}
                </div>
              )}

              {/* 没有更多数据提示 */}
              {!hasMore && doubanData.length > 0 && (
                <div className='text-center text-gray-500 py-8'>
                  已加载全部内容
                </div>
              )}

              {/* 空状态 */}
              {!loading && doubanData.length === 0 && !error && (
                <div className='text-center text-gray-500 py-8'>
                  暂无相关内容
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </PageLayout>
  );
}

export default function DoubanPage() {
  return (
    <Suspense>
      <DoubanPageClient />
    </Suspense>
  );
}
