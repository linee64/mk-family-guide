import { Fragment, type ReactNode } from "react";

type Kind = "b" | "i" | "s" | "code";

const MARKERS: { mark: string; kind: Kind }[] = [
  { mark: "**", kind: "b" },
  { mark: "*", kind: "b" },
  { mark: "_", kind: "i" },
  { mark: "~", kind: "s" },
  { mark: "`", kind: "code" },
];

const BEFORE_OK = /[\s(\[{«"'“„,.:;!?—–\-]/;
const AFTER_OK = /[\s)\]}»"'”.,:;!?—–\-]/;

function boundaryBefore(src: string, i: number) {
  return i === 0 || BEFORE_OK.test(src[i - 1]);
}
function boundaryAfter(src: string, i: number) {
  return i >= src.length || AFTER_OK.test(src[i]);
}

function findClose(src: string, from: number, mark: string): number {
  let idx = from;
  while (idx < src.length) {
    const at = src.indexOf(mark, idx);
    if (at < 0) return -1;
    const prev = src[at - 1];
    // For single "*" don't close on the second star of "**".
    const partOfDouble = mark === "*" && (src[at + 1] === "*" || prev === "*");
    if (at > from && prev && !/\s/.test(prev) && !partOfDouble && boundaryAfter(src, at + mark.length)) return at;
    idx = at + 1;
  }
  return -1;
}

function parseInline(src: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let buf = "";
  let i = 0;
  let k = 0;
  const flush = () => {
    if (buf) out.push(buf);
    buf = "";
  };
  while (i < src.length) {
    let matched = false;
    if (boundaryBefore(src, i)) {
      for (const { mark, kind } of MARKERS) {
        if (!src.startsWith(mark, i)) continue;
        if (mark === "*" && src[i + 1] === "*") continue;
        const start = i + mark.length;
        if (start >= src.length || /\s/.test(src[start])) continue;
        const close = findClose(src, start, mark);
        if (close < 0) continue;
        const inner = src.slice(start, close);
        flush();
        const key = `${keyPrefix}-${k++}`;
        if (kind === "b") out.push(<strong key={key}>{parseInline(inner, key)}</strong>);
        else if (kind === "i") out.push(<em key={key}>{parseInline(inner, key)}</em>);
        else if (kind === "s") out.push(<s key={key}>{parseInline(inner, key)}</s>);
        else out.push(<code key={key}>{inner}</code>);
        i = close + mark.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    buf += src[i];
    i += 1;
  }
  flush();
  return out;
}

const BULLET = /^\s*(?:[•●▪◦‣]|[-–—]|\*(?!\*))\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,2})[.)]\s+(.*)$/;

function isListLine(line: string) {
  return BULLET.test(line) || NUMBERED.test(line);
}

/** Safe WhatsApp/markdown-ish renderer: builds React nodes, never injects HTML. */
export function FormattedText({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      if (blocks.length > 0) blocks.push(<div key={`g${key++}`} className="wa-gap" aria-hidden="true" />);
      i += 1;
      continue;
    }
    if (isListLine(line)) {
      const ordered = NUMBERED.test(line);
      const items: { n?: number; text: string }[] = [];
      while (i < lines.length) {
        const n = lines[i].match(NUMBERED);
        const b = lines[i].match(BULLET);
        if (ordered && n) items.push({ n: Number(n[1]), text: n[2] });
        else if (!ordered && b && !n) items.push({ text: b[1] });
        else if (!ordered && n) items.push({ text: n[0].trim() });
        else break;
        i += 1;
      }
      const listKey = `l${key++}`;
      blocks.push(
        ordered ? (
          <ol key={listKey} className="wa-list wa-list-num">
            {items.map((it, idx) => (
              <li key={idx} value={it.n}>{parseInline(it.text, `${listKey}-${idx}`)}</li>
            ))}
          </ol>
        ) : (
          <ul key={listKey} className="wa-list">
            {items.map((it, idx) => (
              <li key={idx}>{parseInline(it.text, `${listKey}-${idx}`)}</li>
            ))}
          </ul>
        )
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !isListLine(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    const pKey = `p${key++}`;
    blocks.push(
      <p key={pKey} className="wa-p">
        {para.map((ln, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <br /> : null}
            {parseInline(ln, `${pKey}-${idx}`)}
          </Fragment>
        ))}
      </p>
    );
  }
  return <div className="wa-rich">{blocks}</div>;
}
