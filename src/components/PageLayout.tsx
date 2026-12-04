import { Heart, Home, Search } from 'lucide-react';
import Link from 'next/link';

import { LogoutButton } from './LogoutButton';
import MobileBottomNav from './MobileBottomNav';
import MobileHeader from './MobileHeader';
import { ThemeToggle } from './ThemeToggle';
import { WallStyleToggle } from './WallStyleToggle';

interface PageLayoutProps {
  children: React.ReactNode;
  activePath?: string;
}

const DESKTOP_NAV = [
  { icon: Home, label: '首页', href: '/' },
  { icon: Search, label: '搜索', href: '/search' },
  { icon: Heart, label: '收藏', href: '/favorites' },
];

const PageLayout = ({ children, activePath = '/' }: PageLayoutProps) => {
  const isNavActive = (href: string) =>
    href === '/'
      ? activePath === '/'
      : activePath === href || activePath.startsWith(`${href}/`);

  return (
    <>
      {/* 桌面端布局：左侧窄图标栏（导航在上，工具在底部） */}
      <div className='hidden md:flex w-full min-h-screen'>
        <aside className='sticky top-0 z-30 flex h-screen w-16 shrink-0 flex-col items-center gap-1 border-r border-gray-200/70 bg-white/95 py-3 dark:border-gray-800 dark:bg-gray-900/95'>
          {/* 导航组：首页 / 搜索 / 收藏 */}
          <nav className='flex flex-col items-center gap-1'>
            {DESKTOP_NAV.map(({ icon: Icon, label, href }) => (
              <Link
                key={href}
                href={href}
                title={label}
                aria-label={label}
                className={`w-10 h-10 p-2 rounded-full flex items-center justify-center transition-colors ${
                  isNavActive(href)
                    ? 'text-green-600 bg-green-100/70 dark:text-green-400 dark:bg-green-900/30'
                    : 'text-gray-600 hover:bg-gray-200/50 dark:text-gray-300 dark:hover:bg-gray-700/50'
                }`}
              >
                <Icon className='w-full h-full' />
              </Link>
            ))}
          </nav>
          {/* 工具组：海报样式 / 退出 / 主题（贴底） */}
          <div className='mt-auto flex flex-col items-center gap-1 [@media(min-width:768px)_and_(max-width:1400px)]:pb-8'>
            <div className='mb-1 h-px w-8 bg-gray-300/70 dark:bg-gray-700' />
            <WallStyleToggle />
            <LogoutButton />
            <ThemeToggle />
          </div>
        </aside>
        <div className='relative min-w-0 flex-1'>{children}</div>
      </div>

      {/* 移动端布局 */}
      <div className='md:hidden flex flex-col min-h-screen w-full'>
        <MobileHeader />
        <main
          className='flex-1 mb-14'
          style={{
            paddingBottom: 'calc(3.5rem + env(safe-area-inset-bottom))',
          }}
        >
          {children}
        </main>
        <MobileBottomNav activePath={activePath} />
      </div>
    </>
  );
};

export default PageLayout;
