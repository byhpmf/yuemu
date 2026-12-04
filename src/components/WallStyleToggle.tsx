'use client';

import { LayoutGrid } from 'lucide-react';

import { getWallStyle, setWallStyle, useWallStyle } from '@/lib/wall-style';

// 海报墙样式切换：圆角留缝隙 <-> 直角无缝
export function WallStyleToggle() {
  const style = useWallStyle();
  const rounded = style === 'rounded';

  return (
    <button
      onClick={() =>
        setWallStyle(getWallStyle() === 'rounded' ? 'seamless' : 'rounded')
      }
      className={`w-10 h-10 flex items-center justify-center rounded-full transition-colors ${
        rounded
          ? 'text-green-600 dark:text-green-400'
          : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100'
      }`}
      aria-label='切换海报样式（圆角/直角）'
      title='海报样式：圆角留缝 / 直角无缝'
    >
      <LayoutGrid className='w-5 h-5' />
    </button>
  );
}
