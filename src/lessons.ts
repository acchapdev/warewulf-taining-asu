export type Lesson = {
  slug: string;
  title: string;
  part: string;
  minutes: number;
  order: number;
  body: string;
};

const files = import.meta.glob("../tutorial/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: raw.slice(match[0].length) };
}

export const lessons: Lesson[] = Object.entries(files)
  .map(([path, raw]) => {
    const slug = path.split("/").pop()!.replace(/\.md$/, "");
    const { meta, body } = parseFrontmatter(raw);
    return {
      slug,
      title: meta.title ?? slug,
      part: meta.part ?? "Lessons",
      minutes: Number(meta.minutes ?? 30),
      order: Number(meta.order ?? 999),
      body,
    };
  })
  .sort((a, b) => a.order - b.order);

export const parts: { name: string; lessons: Lesson[] }[] = (() => {
  const out: { name: string; lessons: Lesson[] }[] = [];
  for (const lesson of lessons) {
    let part = out.find((p) => p.name === lesson.part);
    if (!part) {
      part = { name: lesson.part, lessons: [] };
      out.push(part);
    }
    part.lessons.push(lesson);
  }
  return out;
})();

export const totalMinutes = lessons.reduce((sum, l) => sum + l.minutes, 0);
