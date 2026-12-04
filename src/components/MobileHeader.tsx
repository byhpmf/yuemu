'use client';

import { LogoutButton } from './LogoutButton';
import { ThemeToggle } from './ThemeToggle';
import { WallStyleToggle } from './WallStyleToggle';

const MobileHeader = () => {
  return (
    <header className='md:hidden relative w-full bg-white/70 backdrop-blur-xl border-b border-gray-200/50 shadow-sm dark:bg-gray-900/70 dark:border-gray-700/50'>
      <div className='h-12' />
      <div className='absolute top-1/2 right-4 -translate-y-1/2 flex items-center gap-2'>
        <WallStyleToggle />
        <LogoutButton />
        <ThemeToggle />
      </div>
    </header>
  );
};

export default MobileHeader;
