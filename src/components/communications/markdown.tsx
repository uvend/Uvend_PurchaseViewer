import { Fragment, type ReactNode } from "react";

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let index = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }

    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      nodes.push(<em key={`${keyPrefix}-i-${index}`}>{token.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      nodes.push(
        <a key={`${keyPrefix}-a-${index}`} className="underline" href={match[3]} rel="noreferrer" target="_blank">
          {match[2]}
        </a>,
      );
    }

    last = start + token.length;
    index += 1;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }

  return nodes;
}

export function MarkdownBody({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  function flushList() {
    if (!list) {
      return;
    }

    const items = list.items;
    const ordered = list.ordered;
    const ListTag = ordered ? "ol" : "ul";
    blocks.push(
      <ListTag className={ordered ? "list-decimal pl-5" : "list-disc pl-5"} key={`list-${blocks.length}`}>
        {items.map((item, index) => (
          <li key={index}>{inline(item, `li-${blocks.length}-${index}`)}</li>
        ))}
      </ListTag>,
    );
    list = null;
  }

  lines.forEach((line, index) => {
    const bullet = line.match(/^\s*[-*]\s+(.+)/);
    const numbered = line.match(/^\s*\d+\.\s+(.+)/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet || numbered)?.[1] || "");
      return;
    }

    flushList();
    if (!line.trim()) {
      return;
    }

    if (line.startsWith("### ")) {
      blocks.push(<h3 className="text-base font-semibold" key={index}>{inline(line.slice(4), `h-${index}`)}</h3>);
    } else if (line.startsWith("## ")) {
      blocks.push(<h2 className="text-lg font-semibold" key={index}>{inline(line.slice(3), `h-${index}`)}</h2>);
    } else if (line.startsWith("# ")) {
      blocks.push(<h1 className="text-xl font-semibold" key={index}>{inline(line.slice(2), `h-${index}`)}</h1>);
    } else {
      blocks.push(<p key={index}>{inline(line, `p-${index}`)}</p>);
    }
  });

  flushList();

  return (
    <div className="grid gap-2 text-sm leading-6">
      {blocks.map((block, index) => (
        <Fragment key={index}>{block}</Fragment>
      ))}
    </div>
  );
}
