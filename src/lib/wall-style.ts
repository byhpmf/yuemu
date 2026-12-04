'use client';

import { useEffect, useState } from 'react';

// 海报墙样式：seamless = 直角无缝（默认），rounded = 圆角留缝隙
export type WallStyle = 'seamless' | 'rounded';

const STORAGE_KEY = 'moontv_wall_style';
const EVENT_NAME = 'wall-style-change';

export function getWallStyle(): WallStyle {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'rounded'
      ? 'rounded'
      : 'seamless';
  } catch {
    return 'seamless';
  }
}

export function setWallStyle(style: WallStyle) {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // 忽略存储失败
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: style }));
}

export function useWallStyle(): WallStyle {
  const [style, setStyle] = useState<WallStyle>('seamless');

  useEffect(() => {
    setStyle(getWallStyle());
    const handler = () => setStyle(getWallStyle());
    window.addEventListener(EVENT_NAME, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
      window.removeEventListener('storage', handler);
    };
  }, []);

  return style;
}
