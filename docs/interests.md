# interests

About (`/`) sets out what the site is about by counting: every `tags` entry across
every note in `src/content/posts`, tallied, in one of two orders.

Every note also carries a **kind** — `project`, and `post` once there is
writing that is not a project. Kinds live in the same list as the subjects,
because a tag is a tag and the filter already understands them, but they are
held apart wherever a reader meets them: off this list, since "project" is
nobody's interest, off the cards, since it is on all nine at once and so says
nothing on any of them, and in their own group in the filter, which is where
they earn their place the first time there are two kinds to tell apart.

*Greatest* is by how often a tag comes up — what he keeps returning to.
*Recent* is by when a tag was last touched, dated by the last commit on the
project carrying it — what he is on now. The difference between the two orders
is the interesting part, so both are worth having: a preoccupation that has
gone quiet ranks high in one and low in the other.

The page renders the default order server-side and carries both positions on
each tag, so the list is correct before any JavaScript runs and correct if none
ever does; the dropdown reorders the DOM rather than applying a CSS `order`,
because a ranked list's sequence is its content and a screen reader should get
the order the page claims to be showing.

Tags live on the note rather than on the project because the note is the part
that is not a repository — writing with no repo behind it would carry tags the
same way. `src/lib/interests.ts` does the counting.

## filtering

There is one filtered view of the projects and it is the index with a query on
it: `/projects?tags=print,music`. The dropdown on the heading line writes that query
and narrows the grid in the browser.

The filter offers the subjects, and — once there is more than one kind — a
group for the kinds above them. A kind filters like any other tag whether or
not it is offered: `?tags=project` works today, it is just not worth a
checkbox while everything is one.

**Ticking tags narrows**: a project has to carry all of them. On nine projects
most second picks land on nothing, so an option that would take the result to
zero is disabled as the selection changes — a reader cannot click their way
into an empty page. The empty state exists anyway, for a `?tags=` typed by
hand.

The whole grid is rendered and the browser hides what does not match, so with
scripting off every project is listed and reachable and the only thing missing
is the narrowing. About’s interests link to the same query.

The panel is laid over the grid rather than above it, because opening a filter
should not move the thing you are about to filter — which is also why it
closes on Escape and on a click outside, neither of which a `<details>` does
by itself.

A card prints its own tags but does not link them: the card is already one
anchor and an anchor cannot hold another. The tag that matched is drawn in, so
it is clear which one put the card there.
