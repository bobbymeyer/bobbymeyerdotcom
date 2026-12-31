# layout

## marginalia

Wrap anything that can sit in the right column at wide widths, on a page that
has one (`.post-aside`):

```html
<div class="marginalia">

## Section title

A note, figure, or code group.

</div>
```

At 1200px and up, the block moves beside the nearest preceding paragraph,
heading, or list — skipping other marginalia and decorative elements in
between. Optional `data-anchor="section-id"` pins it to a specific heading.
If the margin row is taken, the block stays inline in the article with a lighter
indented treatment (`.marginalia-inline`). A project page has no right column,
so marginalia there stay in the article.

## layout widths

| Viewport | Columns | Index | Project layout |
| --- | --- | --- | --- |
| Phone (&lt; 640px) | 1 | Stacked | Stacked |
| Tablet (640–1199px) | 2 | Two up, featured first | Stacked |
| Desktop (1200–1599px) | 4 | Four up, featured first | One column, facts on one line |
| Ultrawide (1600px+) | 4, capped width | As above | As above |

Prose in the note and the README keeps a 70ch measure on the wide layouts. Tables, code,
figures, sketches and marginalia go on using the full width.
