import { useCallback, useEffect, useMemo, useState } from "react";
import Markdown from "./Markdown";
import { lessons, parts, totalMinutes } from "./lessons";

const STORAGE_KEY = "warewulf-course-progress";

function slugFromHash(): string {
  const raw = window.location.hash.replace(/^#\/?/, "");
  return lessons.some((l) => l.slug === raw) ? raw : lessons[0].slug;
}

function loadProgress(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export default function App() {
  const [slug, setSlug] = useState(slugFromHash);
  const [done, setDone] = useState<Set<string>>(loadProgress);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setSlug(slugFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...done]));
  }, [done]);

  const navigate = useCallback((next: string) => {
    window.location.hash = `#/${next}`;
    setSlug(next);
    setNavOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const index = lessons.findIndex((l) => l.slug === slug);
  const lesson = lessons[index];
  const prev = lessons[index - 1];
  const next = lessons[index + 1];

  const toggle = useCallback((target: string) => {
    setDone((current) => {
      const copy = new Set(current);
      if (copy.has(target)) copy.delete(target);
      else copy.add(target);
      return copy;
    });
  }, []);

  const percent = useMemo(
    () => Math.round((lessons.filter((l) => done.has(l.slug)).length / lessons.length) * 100),
    [done],
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-300">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-zinc-800 bg-zinc-950/90 px-4 py-3 backdrop-blur md:hidden">
        <button
          onClick={() => setNavOpen((v) => !v)}
          className="rounded-md border border-zinc-700 px-2.5 py-1 text-sm text-zinc-300"
          aria-label="Toggle navigation"
        >
          {navOpen ? "Close" : "Lessons"}
        </button>
        <span className="truncate text-sm text-zinc-400">{lesson.title}</span>
      </header>

      <div className="mx-auto flex max-w-7xl">
        <aside
          className={`${
            navOpen ? "block" : "hidden"
          } fixed inset-x-0 top-12 z-20 max-h-[calc(100vh-3rem)] overflow-y-auto border-b border-zinc-800 bg-zinc-950 px-4 pb-6 md:sticky md:top-0 md:block md:h-screen md:w-80 md:shrink-0 md:border-b-0 md:border-r md:px-5 md:py-6`}
        >
          <div className="mb-6 hidden md:block">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
              Self-paced course
            </div>
            <h1 className="mt-1 text-lg font-semibold text-zinc-100">Warewulf 4</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Taking over a cluster implementation
            </p>
          </div>

          <div className="mb-6">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>
                {lessons.filter((l) => done.has(l.slug)).length} of {lessons.length} lessons
              </span>
              <span>{percent}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-600">
              {Math.round(totalMinutes / 60)} h of lessons · 30–60 min per sitting
            </div>
          </div>

          <nav className="space-y-5">
            {parts.map((part) => (
              <div key={part.name}>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  {part.name}
                </div>
                <ul className="space-y-0.5">
                  {part.lessons.map((l) => {
                    const active = l.slug === slug;
                    const complete = done.has(l.slug);
                    return (
                      <li key={l.slug} className="flex items-center gap-1">
                        <button
                          onClick={() => toggle(l.slug)}
                          title={complete ? "Mark as not done" : "Mark as done"}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[11px] ${
                            complete
                              ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                              : "border-zinc-700 text-transparent hover:border-zinc-500"
                          }`}
                        >
                          ✓
                        </button>
                        <button
                          onClick={() => navigate(l.slug)}
                          className={`flex flex-1 items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-sm ${
                            active
                              ? "bg-zinc-800/80 text-zinc-100"
                              : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                          }`}
                        >
                          <span className="leading-snug">{l.title}</span>
                          <span className="shrink-0 text-[11px] text-zinc-600">{l.minutes}m</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-5 py-8 md:px-12 md:py-12">
          <div className="mx-auto max-w-3xl">
            <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span className="rounded-full border border-zinc-800 px-2 py-0.5 uppercase tracking-wider">
                {lesson.part}
              </span>
              <span>Lesson {index + 1} of {lessons.length}</span>
              <span>·</span>
              <span>~{lesson.minutes} min</span>
              {done.has(lesson.slug) && (
                <span className="text-emerald-400">· completed</span>
              )}
            </div>

            <Markdown markdown={lesson.body} onNavigate={navigate} />

            <div className="mt-12 flex flex-col gap-3 border-t border-zinc-800 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-2">
                {prev && (
                  <button
                    onClick={() => navigate(prev.slug)}
                    className="rounded-md border border-zinc-800 px-3 py-2 text-sm text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                  >
                    ← {prev.title}
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => toggle(lesson.slug)}
                  className={`rounded-md border px-3 py-2 text-sm ${
                    done.has(lesson.slug)
                      ? "border-emerald-600/60 bg-emerald-500/10 text-emerald-300"
                      : "border-zinc-700 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  {done.has(lesson.slug) ? "✓ Done" : "Mark complete"}
                </button>
                {next && (
                  <button
                    onClick={() => {
                      if (!done.has(lesson.slug)) toggle(lesson.slug);
                      navigate(next.slug);
                    }}
                    className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-emerald-50 hover:bg-emerald-500"
                  >
                    Next: {next.title} →
                  </button>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
