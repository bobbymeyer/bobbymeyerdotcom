/**
 * A title without the emoji it opens with. Titles in the notes carry one —
 * 🐼, 🌳 — and the site sets names only, as words: the index and a project's
 * own page alike. A title with no mark comes back whole.
 */
export function withoutMark(title: string): string {
  const match = title.match(/^(\p{Extended_Pictographic}️?|\p{Regional_Indicator}{2})\s+(.*)$/u);
  return match ? match[2]! : title;
}
