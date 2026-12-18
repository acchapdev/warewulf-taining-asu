import { useEffect, useMemo, useRef } from "react";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: false });

type Props = {
  markdown: string;
  onNavigate: (slug: string) => void;
};

export default function Markdown({ markdown, onNavigate }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => marked.parse(markdown) as string, [markdown]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.querySelector(".copy-btn")) return;
      const btn = document.createElement("button");
      btn.className = "copy-btn";
      btn.type = "button";
      btn.textContent = "Copy";
      btn.addEventListener("click", () => {
        const text = pre.querySelector("code")?.textContent ?? pre.textContent ?? "";
        navigator.clipboard?.writeText(text).then(
          () => {
            btn.textContent = "Copied";
            window.setTimeout(() => (btn.textContent = "Copy"), 1200);
          },
          () => {
            btn.textContent = "Failed";
            window.setTimeout(() => (btn.textContent = "Copy"), 1200);
          },
        );
      });
      pre.appendChild(btn);
    });

    root.querySelectorAll("a").forEach((a) => {
      const href = a.getAttribute("href") ?? "";
      if (/^https?:\/\//.test(href)) {
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noreferrer");
        return;
      }
      const m = href.match(/^(\d{2}-[a-z0-9-]+)\.html$/);
      if (m) {
        a.addEventListener("click", (e) => {
          e.preventDefault();
          onNavigate(m[1]);
        });
      }
    });
  }, [html, onNavigate]);

  return <div ref={ref} className="md" dangerouslySetInnerHTML={{ __html: html }} />;
}
