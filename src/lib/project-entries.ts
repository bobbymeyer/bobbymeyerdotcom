import { getCollection, type CollectionEntry } from 'astro:content';
import { POST_PALETTE } from '@/palette';
import { PROJECTS, projectSlug, isFeatured, isInteractive, type ProjectDef } from '@/projects';
import { cleanReadmeHtml } from '@/lib/github-text';
import {
  ghHtml,
  ghJson,
  hasToken,
  type Commit,
  type Release,
  type Repo,
  type Tag,
} from '@/lib/github';

export interface ProjectEntry {
  /**
   * A project is a repository in `src/projects.ts`, and may have a note. A
   * post is a note tagged `post` with no repository behind it: it has no
   * README and no version, and says its own title and dates.
   */
  kind: 'project' | 'post';
  slug: string;
  href: string;
  title: string;
  summary: string;
  version: string | null;
  versionUrl: string | null;
  bg: string;
  splash: string | undefined;
  /**
   * What this project is about, from its note's frontmatter. The index prints
   * them on the card, the about page counts them, and each one has a page of
   * its own listing everything that carries it.
   */
  tags: string[];
  /**
   * What it is built with, from its note's frontmatter: languages,
   * frameworks, libraries, formats. Its own group in the filter, and held
   * apart from `tags` because a tool is not a subject.
   */
  stack: string[];
  /** Wears a star on the index, and is a group of its own in the filter. */
  featured: boolean;
  /** Sorted below the other live projects. See `demote` in src/projects.ts. */
  demote: boolean;
  /** Runs on its own page; the index marks it with a registration target. */
  interactive: boolean;
  /**
   * Where it runs on this domain, when it is too big to run in its note. The
   * project page opens with a "Run in Browser" button to it. See `run` in
   * src/projects.ts.
   */
  run: string | null;
  /** When the repository was created. */
  published: Date;
  /**
   * The last commit on the default branch — the date the index sorts on,
   * within its half of the list.
   */
  updated: Date;
  /** Null for a post, which has no repository behind it. */
  repo: {
    nameWithOwner: string;
    url: string;
    homepage: string | null;
    language: string | null;
    topics: string[];
    stars: number;
    /**
     * Archived on GitHub: the splash says so, it loses its colour, and the
     * project sorts below the live ones.
     */
    archived: boolean;
  } | null;
  readmeHtml: string | null;
  note: CollectionEntry<'posts'> | null;
}

let cached: Promise<ProjectEntry[]> | null = null;

/**
 * Every project and post on the site, newest change first, archived ones last. Memoised:
 * the index, each project page and the feed all ask for this during one build,
 * and they should agree with each other and cost one read of GitHub between
 * them.
 */
export function projectEntries(): Promise<ProjectEntry[]> {
  cached ??= build();
  return cached;
}

export async function projectEntry(slug: string): Promise<ProjectEntry | undefined> {
  return (await projectEntries()).find((entry) => entry.slug === slug);
}

async function build(): Promise<ProjectEntry[]> {
  if (!hasToken) {
    console.warn(
      '[projects] No GITHUB_TOKEN — reading GitHub unauthenticated, 60 requests an hour.',
    );
  }

  const notes = new Map(
    (await getCollection('posts', ({ data }) => !data.draft)).map((note) => [
      note.id.replace(/\.mdx?$/, ''),
      note,
    ]),
  );

  const visible = PROJECTS.filter((project) => import.meta.env.DEV || !project.draft);
  const loaded = await Promise.all(visible.map((project) => guard(project, notes)));
  const entries = loaded.filter((entry): entry is ProjectEntry => entry !== null);

  for (const [slug, note] of notes) {
    if (entries.some((entry) => entry.slug === slug)) continue;

    if (normalizeTags(note.data.tags).includes('post')) {
      entries.push(postEntry(slug, note));
    } else {
      console.warn(
        `[projects] src/content/posts/${slug}.md has no project in src/projects.ts ` +
          'and is not tagged `post`.',
      );
    }
  }

  return entries.sort(byBandThenUpdated);
}

/**
 * Whether a project sorts to the bottom.
 *
 * Featured used to sort to the top, on the grounds that a commit date cannot
 * tell you which projects are worth stopping on and the tag can. It is a
 * filter of its own now, which asks the question better than an order can:
 * an order says "these three matter" to everyone at once and cannot be turned
 * off, and nobody reading a list sorted by date can tell which part of it is
 * the date talking.
 *
 * Archived stays down, and is not the same kind of rule. Archiving is the
 * last commit a project gets, so a finished project would otherwise arrive at
 * the head of a list ordered by last change on the strength of being finished.
 * That is a correction for a date that lies rather than a ranking.
 *
 * A demoted project is the same sort of correction for the opposite problem.
 * This site is committed to every time any of the others is published, so its
 * date is always the newest and never means anything — left alone it would
 * open the list forever, on the card for the page you are already reading. It
 * goes under the live projects and above the archived, because it is neither
 * finished nor competing.
 */
function band(entry: ProjectEntry): number {
  if (entry.repo?.archived) return 2;
  return entry.demote ? 1 : 0;
}

/**
 * The order the index and the feed both use: newest change first, with the
 * demoted under the live and the archived under those.
 */
function byBandThenUpdated(a: ProjectEntry, b: ProjectEntry): number {
  const bands = band(a) - band(b);
  if (bands !== 0) return bands;
  return b.updated.valueOf() - a.updated.valueOf();
}

/**
 * A project that cannot be read is a broken page, and a broken page should not
 * ship: a build stops and says which repository and why, and the deploy that
 * is already live stays live. Development is the other way round — one renamed
 * repository should not stand between you and the stylesheet you are editing —
 * so there it is a warning and the project drops off the list until it reads.
 */
async function guard(
  project: ProjectDef,
  notes: Map<string, CollectionEntry<'posts'>>,
): Promise<ProjectEntry | null> {
  try {
    return await load(project, notes);
  } catch (error) {
    if (!import.meta.env.DEV) throw error;
    console.warn(`[projects] Skipping ${project.repo}: ${(error as Error).message}`);
    return null;
  }
}

async function load(
  project: ProjectDef,
  notes: Map<string, CollectionEntry<'posts'>>,
): Promise<ProjectEntry> {
  const slug = projectSlug(project);
  const path = `/repos/${project.repo}`;

  const repo = await ghJson<Repo>(path);
  if (!repo) throw new Error(`[projects] ${project.repo} is not readable — check src/projects.ts.`);
  if (repo.private) {
    throw new Error(
      `[projects] ${project.repo} is private. The site is public and the README would be ` +
        'too; make the repository public or take it out of src/projects.ts.',
    );
  }

  const [readme, release, tags, head] = await Promise.all([
    ghHtml(`${path}/readme`),
    ghJson<Release>(`${path}/releases/latest`),
    ghJson<Tag[]>(`${path}/tags?per_page=1`),
    ghJson<Commit[]>(`${path}/commits?sha=${encodeURIComponent(repo.default_branch)}&per_page=1`),
  ]);

  // An interactive project is one a reader can run, and the page has to let
  // them: in the note, as a sketch, or at a path of its own, behind the
  // button. One that says it is interactive and does neither is a mark on the
  // index with nothing behind it.
  if (isInteractive(project) && !project.run && !notes.get(slug)?.data.sketch) {
    throw new Error(
      `[projects] ${project.repo} is tagged \`interactive\` but has no \`run\` path in ` +
        `src/projects.ts and no \`sketch\` in src/content/posts/${slug}.md.`,
    );
  }

  const lastCommit = head?.[0]?.commit.committer?.date;
  const version = versionOf(repo, release, tags?.[0] ?? null);

  return {
    kind: 'project',
    slug,
    href: `/posts/${slug}`,
    title: project.title ?? repo.name,
    summary: project.summary ?? repo.description ?? '',
    version: version?.label ?? null,
    versionUrl: version?.url ?? null,
    bg: project.bg_color,
    splash: project.splash,
    tags: normalizeTags(notes.get(slug)?.data.tags),
    stack: normalizeTags(notes.get(slug)?.data.stack),
    featured: isFeatured(project),
    demote: project.demote ?? false,
    interactive: isInteractive(project),
    run: project.run ?? null,
    published: new Date(repo.created_at),
    updated: new Date(lastCommit ?? repo.pushed_at),
    repo: {
      nameWithOwner: repo.full_name,
      url: repo.html_url,
      homepage: repo.homepage?.trim() ? repo.homepage : null,
      language: repo.language,
      topics: repo.topics ?? [],
      stars: repo.stargazers_count,
      archived: repo.archived,
    },
    readmeHtml: readme
      ? cleanReadmeHtml(readme, { nameWithOwner: repo.full_name, branch: repo.default_branch })
      : null,
    note: notes.get(slug) ?? null,
  };
}

/**
 * A standalone post: a note with no repository behind it.
 *
 * Everything a project reads from GitHub, a post says in its frontmatter or
 * goes without — no README, no version. It is interactive when it
 * runs a sketch, which is the same thing the mark means on a project: the
 * thing is here to be played with, not only read about.
 *
 * A post missing its title or its date is a page with a hole in it, so the
 * build stops, the way it does for a repository it cannot read.
 */
function postEntry(slug: string, note: CollectionEntry<'posts'>): ProjectEntry {
  const { title, summary, date, updated, color, splash, sketch } = note.data;
  if (!title || !date) {
    throw new Error(
      `[projects] src/content/posts/${slug}.md is a post and needs a \`title\` and a \`date\`.`,
    );
  }

  return {
    kind: 'post',
    slug,
    href: `/posts/${slug}`,
    title,
    summary: summary ?? '',
    version: null,
    versionUrl: null,
    bg: POST_PALETTE[color],
    splash,
    tags: normalizeTags(note.data.tags),
    stack: normalizeTags(note.data.stack),
    featured: false,
    demote: false,
    interactive: Boolean(sketch),
    run: null,
    published: date,
    updated: updated ?? date,
    repo: null,
    readmeHtml: null,
    note,
  };
}

/**
 * A note's tags, tidied and deduplicated.
 *
 * Lowercased so that `Print` and `print` are one interest rather than two,
 * and order is kept as written — a note lists what it is mostly about first,
 * and the card prints them in that order.
 */
function normalizeTags(tags: string[] | undefined): string[] {
  const seen = new Set<string>();

  for (const raw of tags ?? []) {
    const tag = raw.trim().toLowerCase();
    if (tag) seen.add(tag);
  }

  return [...seen];
}

/**
 * What version a project is at.
 *
 * A release is the answer when there is one. Plenty of repositories tag and
 * never cut one — a gem push is the release, and GitHub's Releases tab stays
 * empty — so the newest tag answers for those. GitHub returns tags newest
 * first, and a tag page renders whether or not a release was made from it.
 *
 * Only a name that reads as a version counts. A tag is sometimes a bookmark
 * rather than a number — succession tags its printed decks, and
 * `print-deck-2026-10-01-09884ab` set as a superscript ran off the end of its
 * card — so a name that does not start with digits says nothing here.
 */
function versionOf(
  repo: Repo,
  release: Release | null,
  tag: Tag | null,
): { label: string; url: string } | null {
  const name = release?.tag_name ?? tag?.name;
  if (!name || !/^v?\d+(\.\d+)*([-+.][\w.-]+)?$/.test(name)) return null;

  return {
    label: name.replace(/^v/, ''),
    url: release?.html_url ?? `${repo.html_url}/releases/tag/${encodeURIComponent(name)}`,
  };
}
