'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';

import { Trash2 } from 'lucide-react';

import {
  clearAllPlayRecords,
  getAllPlayRecords,
  type PlayRecord,
} from '@/lib/db.client';
import { processImageUrl } from '@/lib/utils';
import { useWallStyle } from '@/lib/wall-style';

import PageLayout from '@/components/PageLayout';

type HistoryItem = {
  id: string;
  source: string;
  record: PlayRecord;
};

function HistoryClient() {
  const wallRounded = useWallStyle() === 'rounded';
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    (async () => {
      const all = await getAllPlayRecords();
      const sorted = Object.entries(all)
        .sort(([, a], [, b]) => b.save_time - a.save_time)
        .map(([key, record]) => {
          const plusIndex = key.indexOf('+');
          return {
            id: key.slice(plusIndex + 1),
            source: key.slice(0, plusIndex),
            record,
          } as HistoryItem;
        });
      setItems(sorted);
    })();
  }, []);

  return (
    <PageLayout activePath='/history'>
      <div className={`${wallRounded ? 'px-2' : 'px-0'} sm:px-10 py-3 sm:py-6`}>
        <div className={wallRounded ? 'max-w-[95%] mx-auto' : 'sm:max-w-[95%] sm:mx-auto'}>
          {/* 顶栏：右上角清空历史（垃圾桶图标 + 二次确认） */}
          <div className={`mb-3 flex items-center justify-end ${wallRounded ? '' : 'px-2'} sm:px-0`}>
            {items && items.length > 0 && (
              <button
                className='w-9 h-9 rounded-full bg-black/5 dark:bg-white/10 text-gray-600 dark:text-gray-300 flex items-center justify-center active:scale-95 transition-transform'
                onClick={() => setConfirmClear(true)}
                aria-label='清空全部历史记录'
                title='清空全部历史记录'
              >
                <Trash2 className='w-[18px] h-[18px]' />
              </button>
            )}
          </div>

          {items === null ? (
            <div className={`grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 ${wallRounded ? 'gap-2' : 'gap-0'}`}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`${wallRounded ? 'rounded-xl' : ''} bg-gray-200/80 animate-pulse dark:bg-gray-800 ${
                    i === 0
                      ? 'col-span-full aspect-[2/1] w-full'
                      : 'aspect-[2/3] w-full'
                  }`}
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className='text-center text-gray-500 py-16 dark:text-gray-400'>
              暂无观看记录
            </div>
          ) : (
            <div className={`grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 ${wallRounded ? 'gap-2' : 'gap-0'} [grid-auto-flow:dense]`}>
              {items.map((item, i) => {
                const full = i === 0;
                const wide = !full && i % 7 === 4;
                const r = item.record;
                const progress =
                  r.total_time > 0
                    ? Math.min(100, Math.round((r.play_time / r.total_time) * 100))
                    : 0;
                return (
                  <Link
                    key={item.id + item.source}
                    href={`/play?source=${item.source}&id=${
                      item.id
                    }&title=${encodeURIComponent(r.title)}${
                      r.year ? `&year=${r.year}` : ''
                    }`}
                    className={`group relative overflow-hidden ${wallRounded ? 'rounded-xl' : ''} ${
                      full
                        ? 'col-span-full aspect-[2/1] w-full'
                        : wide
                          ? 'col-span-2 h-full min-h-[7rem]'
                          : 'aspect-[2/3] w-full'
                    }`}
                  >
                    <Image
                      src={processImageUrl(r.cover)}
                      alt={r.title}
                      fill
                      sizes={
                        full
                          ? '(max-width: 640px) 100vw, 90vw'
                          : wide
                            ? '(max-width: 640px) 66vw, 40vw'
                            : '(max-width: 640px) 34vw, 20vw'
                      }
                      className={`${
                        full || wide ? 'object-cover object-top' : 'object-cover'
                      } transition-transform duration-500 group-hover:scale-105`}
                      referrerPolicy='no-referrer'
                    />
                    <div className='absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2.5 pt-10 pb-1.5 pointer-events-none'>
                      <div className='text-left text-white text-[11px] sm:text-sm font-medium truncate drop-shadow'>
                        {r.title}
                      </div>
                      <div className='text-white/70 text-[10px] sm:text-[11px]'>
                        {r.total_episodes > 1
                          ? `第 ${r.index} 集 / 共 ${r.total_episodes} 集`
                          : '电影'}
                        {progress > 0 ? ` · 已看 ${progress}%` : ''}
                      </div>
                      {progress > 0 && (
                        <div className='mt-1.5 h-[3px] rounded-full bg-white/25 overflow-hidden'>
                          <div
                            className='h-full rounded-full bg-green-500'
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 清空确认弹窗 */}
      {confirmClear && (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-6'
          onClick={() => setConfirmClear(false)}
        >
          <div
            className='w-full max-w-xs rounded-3xl bg-white dark:bg-zinc-900 p-5 shadow-2xl'
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className='text-base font-semibold text-gray-900 dark:text-white'>
              清空全部历史记录？
            </h2>
            <p className='mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400'>
              将删除全部 {items?.length ?? 0} 条观看记录，此操作不可恢复。
            </p>
            <div className='mt-5 flex gap-3'>
              <button
                className='flex-1 h-10 rounded-full bg-black/5 dark:bg-white/10 text-sm font-medium text-gray-700 dark:text-gray-200 active:scale-[0.98] transition-transform'
                onClick={() => setConfirmClear(false)}
              >
                取消
              </button>
              <button
                className='flex-1 h-10 rounded-full bg-red-500 text-sm font-medium text-white active:scale-[0.98] transition-transform'
                onClick={async () => {
                  await clearAllPlayRecords();
                  setItems([]);
                  setConfirmClear(false);
                }}
              >
                确认清空
              </button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

export default function HistoryPage() {
  return (
    <Suspense>
      <HistoryClient />
    </Suspense>
  );
}
