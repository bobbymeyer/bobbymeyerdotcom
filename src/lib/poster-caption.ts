/**
 * A poster's caption in the modal, read off its filename: a leading
 * `YYYY-MM-DD-` is its date, and the rest is its name, downcased —
 * `2026-12-29-form-and-interval` is 2026.12.29, form and interval.
 * A filename without a date is all name.
 */
export type PosterCaption = {
  /** The day as written, for `<time datetime>`. */
  date?: string;
  /** The day as read, largest unit first: `2026.12.29`. */
  dateLabel?: string;
  title: string;
};

const DATED = /^(\d{4})-(\d{2})-(\d{2})[-_]+(.+)$/;

const words = (name: string) =>
  name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

export function posterCaption(slug: string): PosterCaption {
  const match = DATED.exec(slug);
  if (match) {
    const [, year, month, day, rest] = match;
    const when = new Date(Date.UTC(+year!, +month! - 1, +day!));
    // `Date` rolls an impossible day over into the next month; a real one comes back as written.
    if (when.getUTCMonth() === +month! - 1 && when.getUTCDate() === +day!) {
      return { date: `${year}-${month}-${day}`, dateLabel: `${year}.${month}.${day}`, title: words(rest!) };
    }
  }
  return { title: words(slug) };
}
