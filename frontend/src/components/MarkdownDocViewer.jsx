import React, { useMemo } from "react";
import { getSafeHref } from "../lib/safeUrl";

/**
 * Format inline markdown tokens: **bold**, `code`, [link](url), and bare URLs
 */
function formatInline(text) {
  if (!text) return null;

  // Regex pattern matching [link](url), bare URLs, `code`, and **bold**
  const regex =
    /(\[([^\]]+)\]\(([^)]+)\)|(https?:\/\/[^\s<)]+)|`([^`]+)`|\*\*([^*]+)\*\*)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      // Markdown link: [text](url) - strictly sanitize href against javascript:/data:/vbscript:
      const safeHref = getSafeHref(match[3]);
      if (safeHref) {
        parts.push(
          <a
            key={match.index}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1c1917] hover:text-black dark:text-[#1c1917] dark:hover:text-black underline underline-offset-4 decoration-[#d5cbba] hover:decoration-[#1c1917] dark:decoration-[#78716c] dark:hover:decoration-black transition-colors break-words"
          >
            {match[2]}
          </a>,
        );
      } else {
        parts.push(match[2]);
      }
    } else if (match[4]) {
      // Bare URL: https://...
      const safeBareHref = getSafeHref(match[4]);
      if (safeBareHref) {
        parts.push(
          <a
            key={match.index}
            href={safeBareHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1c1917] hover:text-black dark:text-[#1c1917] dark:hover:text-black underline underline-offset-4 decoration-[#d5cbba] hover:decoration-[#1c1917] dark:decoration-[#78716c] dark:hover:decoration-black transition-colors break-words"
          >
            {match[4]}
          </a>,
        );
      } else {
        parts.push(match[4]);
      }
    } else if (match[5]) {
      // Code: `code`
      parts.push(
        <code
          key={match.index}
          className="inline-block max-w-full px-1.5 py-0.5 rounded bg-[#e8dfd0] border border-[#1c1917]/40 text-[#1c1917] dark:bg-[#f5eedf] dark:border-black dark:text-[#1c1917] font-mono text-xs break-words align-baseline"
        >
          {match[5]}
        </code>,
      );
    } else if (match[6]) {
      // Bold: **bold**
      parts.push(
        <strong
          key={match.index}
          className="font-semibold text-[#1c1917] dark:text-[#1c1917]"
        >
          {match[6]}
        </strong>,
      );
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

/**
 * Parses markdown into structured sections and blocks.
 */
function parseMarkdownDoc(md) {
  if (!md) return [];
  const clean = md.replace(/\r\n/g, "\n").trim();
  const rawSections = clean.split(/\n\s*---\s*\n/);
  const sections = [];

  for (let i = 1; i < rawSections.length; i++) {
    const secText = rawSections[i].trim();
    if (!secText) continue;

    const lines = secText.split("\n");
    let heading = "";
    let contentStartIndex = 0;

    if (lines[0].startsWith("## ")) {
      heading = lines[0].replace(/^##\s+/, "").trim();
      contentStartIndex = 1;
    }

    const bodyText = lines.slice(contentStartIndex).join("\n").trim();
    const rawBlocks = bodyText.split(/\n\n+/);
    const blocks = [];

    for (const b of rawBlocks) {
      const trimmed = b.trim();
      if (!trimmed) continue;

      if (trimmed.startsWith(">")) {
        // Blockquote / alert notice
        const bqText = trimmed
          .split("\n")
          .map((l) => l.replace(/^>\s*/, ""))
          .join("\n")
          .trim();
        blocks.push({ type: "blockquote", text: bqText });
      } else if (/^\d+\.\s+/.test(trimmed)) {
        // Numbered list
        const items = trimmed
          .split(/\n(?=\d+\.\s+)/)
          .map((item) => item.replace(/^\d+\.\s+/, "").trim());
        blocks.push({ type: "ol", items });
      } else if (/^-\s+/.test(trimmed)) {
        // Bullet list
        const items = trimmed
          .split(/\n(?=-\s+)/)
          .map((item) => item.replace(/^-\s+/, "").trim());
        blocks.push({ type: "ul", items });
      } else {
        // Standard paragraph
        blocks.push({ type: "p", text: trimmed });
      }
    }

    sections.push({ heading, blocks });
  }

  return sections;
}

export default function MarkdownDocViewer({
  markdown,
  id = "document-content-body",
}) {
  const sections = useMemo(() => parseMarkdownDoc(markdown), [markdown]);

  return (
    <article
      id={id}
      className="rounded-lg bg-[#faf5ec] dark:bg-[#e8dfd0] card-3d p-4 sm:p-8 space-y-8 text-sm text-[#292524] dark:text-[#292524] leading-relaxed font-sans break-words max-w-full overflow-hidden"
    >
      {sections.map((section, sIdx) => (
        <section key={sIdx} className="space-y-3 min-w-0">
          {section.heading && (
            <h2 className="text-base font-semibold text-[#1c1917] dark:text-[#1c1917] break-words">
              {section.heading}
            </h2>
          )}

          {section.blocks.map((block, bIdx) => {
            if (block.type === "blockquote") {
              return (
                <div
                  key={bIdx}
                  className="p-4 rounded-lg bg-[#f2eadc] border border-[#1c1917]/40 dark:bg-[#f5eedf] dark:border-black text-xs font-mono text-[#292524] dark:text-[#292524] leading-relaxed space-y-1 break-words"
                >
                  {block.text.split("\n").map((line, lIdx) => (
                    <div
                      key={lIdx}
                      className="break-words"
                    >
                      {formatInline(line)}
                    </div>
                  ))}
                </div>
              );
            }

            if (block.type === "ol") {
              return (
                <ol
                  key={bIdx}
                  className="list-decimal pl-5 space-y-2 text-[#5c5549] dark:text-[#443e35] break-words"
                >
                  {block.items.map((item, iIdx) => (
                    <li
                      key={iIdx}
                      className="break-words"
                    >
                      {formatInline(item)}
                    </li>
                  ))}
                </ol>
              );
            }

            if (block.type === "ul") {
              return (
                <ul
                  key={bIdx}
                  className="list-disc pl-5 space-y-2 text-[#5c5549] dark:text-[#443e35] break-words"
                >
                  {block.items.map((item, iIdx) => (
                    <li
                      key={iIdx}
                      className="break-words"
                    >
                      {formatInline(item)}
                    </li>
                  ))}
                </ul>
              );
            }

            return (
              <p
                key={bIdx}
                className="text-[#292524] dark:text-[#292524] leading-relaxed break-words"
              >
                {formatInline(block.text)}
              </p>
            );
          })}
        </section>
      ))}
    </article>
  );
}
