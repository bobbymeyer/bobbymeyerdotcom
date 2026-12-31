/**
 * A poster's caption in the modal, read off its filename: a leading
 * `YYYY-MM-DD-` is its date, and the rest is its name, titleized —
 * `2026-12-29-form-and-interval` is December 29, 2026, Form And Interval.
 * A filename without a date is all name.
 */
export type PosterCaption = {
  /** The day as written, for `<time datetime>`. */
  date?: string;
  /** The day as read: `December 29, 2026`. */
  dateLabel?: string;
  title: string;
};

const DATED = /^(\d{4})-(\d{2})-(\d{2})[-_]+(.+)$/;

// UTC both ways, so the day printed is the day in the filename wherever the build runs.
const dateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

const titleize = (words: string) =>
  words
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');

export function posterCaption(slug: string): PosterCaption {
  const match = DATED.exec(slug);
  if (match) {
    const [, year, month, day, rest] = match;
    const when = new Date(Date.UTC(+year!, +month! - 1, +day!));
    // `Date` rolls an impossible day over into the next month; a real one comes back as written.
    if (when.getUTCMonth() === +month! - 1 && when.getUTCDate() === +day!) {
      return { date: `${year}-${month}-${day}`, dateLabel: dateFormat.format(when), title: titleize(rest!) };
    }
  }
  return { title: titleize(slug) };
}
