'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SearchDialog } from '@/features/search/components/search-dialog';
import { sitePath } from '@/lib/site-path';
import { ThemeToggle } from './theme-toggle';

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href={sitePath('/')} aria-label="Stack Atlas home">
          <span className="brand-icon">S</span>
          <span>Stack Atlas</span>
        </Link>
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-nav"
          onClick={() => setMenuOpen((value) => !value)}
        >
          Menu
        </button>
        <nav
          className={`primary-nav${menuOpen ? ' is-open' : ''}`}
          id="primary-nav"
          aria-label="Main navigation"
        >
          <Link href={sitePath('/#topics')}>Explore</Link>
          <Link href={sitePath('/paths/')}>Learning Paths</Link>
          <Link href={sitePath('/topics/')}>Topics</Link>
          <Link href={sitePath('/articles/')}>Articles</Link>
          <Link href={sitePath('/practice/')}>Practice</Link>
          <SearchDialog />
          <Link href={sitePath('/login/')}>Sign in</Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
