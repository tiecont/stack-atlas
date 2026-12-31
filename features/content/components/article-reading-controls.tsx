'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '@/lib/api/client';
import { Drawer } from '@/components/ui/drawer';

export function ArticleReadingBar() {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const next = Math.min(100, Math.max(0, Math.round((window.scrollY / maxScroll) * 100)));
      setPercent(next);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div
      className="article-reading-progress"
      role="progressbar"
      aria-label="Article reading progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span className="article-reading-progress-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

export function ArticleReadingTools({
  articleSlug,
  articleTitle,
}: {
  articleSlug: string;
  articleTitle: string;
}) {
  const [bookmarked, setBookmarked] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteBody, setNoteBody] = useState('');
  const [noteVersion, setNoteVersion] = useState<number | undefined>(undefined);
  const [status, setStatus] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      document.documentElement.removeAttribute('data-zen-reader');
    };
  }, []);

  function toggleZenReader() {
    setZenMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.dataset.zenReader = 'true';
      } else {
        document.documentElement.removeAttribute('data-zen-reader');
      }
      return next;
    });
  }

  async function handleToggleBookmark() {
    setStatus('');
    setNeedsAuth(false);
    try {
      if (bookmarked) {
        await api.deleteBookmark('ARTICLE', articleSlug);
        setBookmarked(false);
        setStatus('Bookmark removed.');
      } else {
        await api.upsertBookmark({
          targetType: 'ARTICLE',
          targetSlug: articleSlug,
          titleSnapshot: articleTitle,
        });
        setBookmarked(true);
        setStatus('Saved to your bookmarks.');
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
        setStatus('Sign in to save bookmarks.');
      } else {
        setStatus(cause instanceof Error ? cause.message : 'Unable to update bookmark.');
      }
    }
  }

  async function handleOpenNotes() {
    setNoteOpen(true);
    setStatus('');
    setNeedsAuth(false);
    try {
      const notes = await api.listStudyNotes({ targetType: 'ARTICLE', targetSlug: articleSlug });
      if (notes[0]) {
        setNoteBody(notes[0].markdownBody);
        setNoteVersion(notes[0].version);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
      }
    }
  }

  async function handleSaveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!noteBody.trim()) return;
    setSaving(true);
    setStatus('');
    setNeedsAuth(false);
    try {
      const saved = await api.upsertStudyNote({
        targetType: 'ARTICLE',
        targetSlug: articleSlug,
        markdownBody: noteBody.trim(),
        ...(noteVersion !== undefined ? { expectedVersion: noteVersion } : {}),
      });
      setNoteVersion(saved.version);
      setStatus(`Study note saved (v${saved.version}).`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
        setStatus('Sign in to save study notes.');
      } else {
        setStatus(cause instanceof Error ? cause.message : 'Unable to save note.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="article-reading-tools" role="group" aria-label="Article reading controls">
      <button
        type="button"
        className="article-tool-btn"
        aria-pressed={bookmarked}
        onClick={() => void handleToggleBookmark()}
      >
        {bookmarked ? 'Bookmarked ★' : 'Bookmark ☆'}
      </button>
      <button
        type="button"
        className="article-tool-btn"
        aria-expanded={noteOpen}
        onClick={() => void handleOpenNotes()}
      >
        Study Notes
      </button>
      <button
        type="button"
        className="article-tool-btn"
        aria-pressed={zenMode}
        onClick={toggleZenReader}
      >
        {zenMode ? 'Exit Zen Reader' : 'Zen Reader'}
      </button>

      {status && (
        <span className="article-tool-status" role="status">
          {status}{' '}
          {needsAuth && (
            <Link className="text-link" href="/login/">
              Sign in
            </Link>
          )}
        </span>
      )}

      <Drawer
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title={`Study Notes · ${articleTitle}`}
      >
        <form onSubmit={handleSaveNote} style={{ display: 'grid', gap: 12 }}>
          <label htmlFor="article-study-note-body" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
            Markdown Study Note
          </label>
          <textarea
            id="article-study-note-body"
            rows={10}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 8,
              border: '1px solid var(--line)',
              background: 'var(--surface-raised)',
              color: 'var(--ink)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.88rem',
            }}
            placeholder="Capture production invariants, failure modes, and key commands…"
            value={noteBody}
            onChange={(event) => setNoteBody(event.target.value)}
          />
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Saving…' : noteVersion !== undefined ? `Update note (v${noteVersion})` : 'Save note'}
          </button>
          {status && (
            <p className="auth-notice" role="status">
              {status}
            </p>
          )}
        </form>
      </Drawer>
    </div>
  );
}

export function ArticleTocScrollspy({
  headings,
}: {
  headings: Array<{ level: 2 | 3 | 4; id: string; title: string }>;
}) {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? '');

  useEffect(() => {
    if (headings.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0.1 },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [headings]);

  if (!headings.length) return null;

  return (
    <nav className="article-toc" aria-label="On this page">
      <strong>On this page</strong>
      {headings.map((item) => {
        const active = item.id === activeId;
        return (
          <a
            className={`toc-level-${item.level}${active ? ' is-active' : ''}`}
            aria-current={active ? 'location' : undefined}
            href={`#${encodeURIComponent(item.id)}`}
            key={`${item.level}-${item.id}`}
          >
            {item.title}
          </a>
        );
      })}
    </nav>
  );
}
