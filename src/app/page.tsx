'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';

// 客户端收藏 API
import { getAllPlayRecords, type PlayRecord } from '@/lib/db.client';
import { processImageUrl } from '@/lib/utils';
import { useWallStyle } from '@/lib/wall-style';
import { DoubanItem, DoubanResult } from '@/lib/types';

import PageLayout from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';

// 首页栏目：热门电影/热门剧集/Top250/综艺/美剧/韩剧/日剧/日漫
const HOME_SECTIONS: {
  key: string;
  title: string;
  type: string;
  tag: string;
  wide?: boolean;
}[] = [
  { key: 'hot-movies', title: '热门电影', type: 'movie', tag: '热门' },
  { key: 'hot-tv', title: '热门剧集', type: 'tv', tag: '热门' },
  { key: 'top250', title: '豆瓣 Top250', type: 'movie', tag: 'top250', wide: true },
  { key: 'variety', title: '综艺', type: 'tv', tag: '综艺' },
  { key: 'us-tv', title: '美剧', type: 'tv', tag: '美剧' },
  { key: 'kr-tv', title: '韩剧', type: 'tv', tag: '韩剧' },
  { key: 'jp-tv', title: '日剧', type: 'tv', tag: '日剧', wide: true },
  { key: 'jp-anime', title: '日漫', type: 'tv', tag: '日本动画' },
];

function HomeClient() {
  const wallRounded = useWallStyle() === 'rounded';
  const [sectionData, setSectionData] = useState<
    Record<string, DoubanItem[]>
  >({});
  const [wallSrc, setWallSrc] = useState('/api/wallpaper');
  const [latestRecord, setLatestRecord] = useState<{
    source: string;
    id: string;
    record: PlayRecord;
  } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const all = await getAllPlayRecords();
        const sorted = Object.entries(all).sort(
          (a, b) => b[1].save_time - a[1].save_time
        );
        if (sorted.length === 0) return;
        const [key, record] = sorted[0];
        const plusIndex = key.indexOf('+');
        setLatestRecord({
          source: key.slice(0, plusIndex),
          id: key.slice(plusIndex + 1),
          record,
        });
      } catch {
        // 无记录时继续观看卡显示占位
      }
    })();
  }, []);
  const { announcement } = useSite();

  const [showAnnouncement, setShowAnnouncement] = useState(() => {
    // 检查本地存储中是否已记录弹窗显示状态
    const hasSeenAnnouncement = localStorage.getItem('hasSeenAnnouncement');
    if (hasSeenAnnouncement !== announcement) {
      return true;
    }
    return !hasSeenAnnouncement && announcement; // 未记录且有公告时显示弹窗
  });

  useEffect(() => {
    // 各栏目并行拉取、独立上屏，一个栏目失败不影响其他栏目；失败自动重试一次
    HOME_SECTIONS.forEach(async (sec) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(
            `/api/douban?type=${sec.type}&tag=${encodeURIComponent(
              sec.tag
            )}&v=2`
          );
          if (!res.ok) throw new Error('fetch failed');
          const data: DoubanResult = await res.json();
          setSectionData((prev) => ({ ...prev, [sec.key]: data.list || [] }));
          return;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          // 重试后仍失败：标记为已加载（空），避免磁贴永久骨架
          setSectionData((prev) => ({ ...prev, [sec.key]: prev[sec.key] ?? [] }));
        }
      }
    });
  }, []);

  const handleCloseAnnouncement = (announcement: string) => {
    setShowAnnouncement(false);
    localStorage.setItem('hasSeenAnnouncement', announcement); // 记录已查看弹窗
  };

  return (
    <PageLayout>
      <div className={`${wallRounded ? 'px-2' : 'px-0'} sm:px-10 pt-1.5 pb-2 sm:py-8 overflow-visible`}>
        <div className={wallRounded ? 'max-w-[95%] mx-auto' : 'sm:max-w-[95%] sm:mx-auto'}>
            <>
              {/* 九大分类海报墙：紧密相连、大小混排，点卡片进栏目 */}
              <div className={`grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 ${wallRounded ? 'gap-2' : 'gap-0'} [grid-auto-flow:dense] grid-rows-4 [height:calc(100dvh-11rem)] sm:grid-rows-none sm:[height:auto] [@media(min-width:768px)_and_(max-width:1400px)]:!h-[calc(100dvh_-_4rem)] [@media(min-width:768px)_and_(max-width:1400px)]:content-center`}>
                {/* 历史记录（宽卡）：封面用最近一条记录，点进看全部观看历史 */}
                {(() => {
                  const tileClass = (wide: boolean) =>
                    `group relative overflow-hidden ${wallRounded ? 'rounded-xl' : ''} ${
                      wide
                        ? 'col-span-2 h-full sm:min-h-[7rem]'
                        : 'h-full w-full sm:aspect-[2/3] sm:h-auto'
                    }`;
                  const labelBlock = (
                    label: string,
                    subtitle?: string
                  ) => (
                    <div className='absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 pt-12 pb-2.5 pointer-events-none'>
                      <div className='text-left text-white text-base sm:text-lg font-bold drop-shadow'>
                        {label}
                      </div>
                      {subtitle && (
                        <div className='text-white/75 text-[11px] sm:text-xs truncate'>
                          {subtitle}
                        </div>
                      )}
                    </div>
                  );
                  const smallLabelBlock = (label: string) => (
                    <div className='absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-2.5 pt-8 pb-2 pointer-events-none'>
                      <div className='text-left text-white/95 text-[11px] sm:text-sm font-medium drop-shadow'>
                        {label}
                      </div>
                    </div>
                  );
                  const posterImg = (
                    poster: string | undefined,
                    label: string,
                    wide: boolean,
                    settled = false
                  ) =>
                    poster ? (
                      <Image
                        src={processImageUrl(poster)}
                        alt={label}
                        fill
                        sizes={
                          wide
                            ? '(max-width: 640px) 66vw, 40vw'
                            : '(max-width: 640px) 34vw, 20vw'
                        }
                        className={`${
                          wide ? 'object-cover object-top' : 'object-cover'
                        } transition-transform duration-500 group-hover:scale-105`}
                        referrerPolicy='no-referrer'
                      />
                    ) : (
                      <div className={`absolute inset-0 bg-gradient-to-br from-gray-300 to-gray-400 dark:from-gray-700 dark:to-gray-800 ${settled ? '' : 'animate-pulse'}`} />
                    );
                  return (
                    <>
                      {latestRecord ? (
                        <Link href='/history' className={tileClass(true)}>
                          {posterImg(latestRecord.record.cover, '历史记录', true)}
                          {labelBlock(
                            '历史记录',
                            `${latestRecord.record.title} · 第${latestRecord.record.index}集`
                          )}
                        </Link>
                      ) : (
                        <Link href='/history' className={tileClass(true)}>
                          {/* 无历史记录时用必应随机壁纸当海报（失败兜底 Bliss） */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={wallSrc}
                            alt='历史记录'
                            onError={() => {
                              if (wallSrc !== '/images/bliss.jpg') {
                                setWallSrc('/images/bliss.jpg');
                              }
                            }}
                            className='absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105'
                          />
                          {labelBlock('历史记录', '暂无观看记录')}
                        </Link>
                      )}
                      {HOME_SECTIONS.map((sec) => {
                        const first = sectionData[sec.key]?.[0];
                        return (
                          <Link
                            key={sec.key}
                            href={`/douban?type=${sec.type}&tag=${sec.tag}&title=${sec.title}`}
                            className={tileClass(!!sec.wide)}
                          >
                            {posterImg(first?.poster, sec.title, !!sec.wide, sec.key in sectionData)}
                            {smallLabelBlock(sec.title)}
                          </Link>
                        );
                      })}
                    </>
                  );
                })()}
              </div>
            </>
        </div>
      </div>
      {announcement && showAnnouncement && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm dark:bg-black/70 p-4 transition-opacity duration-300 ${
            showAnnouncement ? '' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className='w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-gray-900 transform transition-all duration-300 hover:shadow-2xl'>
            <div className='flex justify-between items-start mb-4'>
              <h3 className='text-2xl font-bold tracking-tight text-gray-800 dark:text-white border-b border-green-500 pb-1'>
                提示
              </h3>
              <button
                onClick={() => handleCloseAnnouncement(announcement)}
                className='text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-white transition-colors'
                aria-label='关闭'
              ></button>
            </div>
            <div className='mb-6'>
              <div className='relative overflow-hidden rounded-lg mb-4 bg-green-50 dark:bg-green-900/20'>
                <div className='absolute inset-y-0 left-0 w-1.5 bg-green-500 dark:bg-green-400'></div>
                <p className='ml-4 text-gray-600 dark:text-gray-300 leading-relaxed'>
                  {announcement}
                </p>
              </div>
            </div>
            <button
              onClick={() => handleCloseAnnouncement(announcement)}
              className='w-full rounded-lg bg-gradient-to-r from-green-600 to-green-700 px-4 py-3 text-white font-medium shadow-md hover:shadow-lg hover:from-green-700 hover:to-green-800 dark:from-green-600 dark:to-green-700 dark:hover:from-green-700 dark:hover:to-green-800 transition-all duration-300 transform hover:-translate-y-0.5'
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomeClient />
    </Suspense>
  );
}
