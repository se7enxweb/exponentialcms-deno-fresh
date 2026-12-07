# Rendering components: rich text and images

**What this is.** The Preact components of `@exponentialcms/deno-fresh/preact`: `RichText` renders a rich text field
(`ezxmltext`) and `ExpImage` an image alias, in Fresh routes, layouts and islands. **When to use it.** A page shows
the body or the image of Exponential content.

Quick example:

```ts
import { h } from 'preact';
import { ExpImage, RichText } from '@exponentialcms/deno-fresh/preact';

const body = h(RichText, { xml: '<section><paragraph>Hello</paragraph></section>', headingOffset: 1 });
const image = h(ExpImage, { image: { alt: 'Harbour', variations: [{ alias: 'i480', url: '/h-480.jpg', width: 480, height: 320 }] }, alias: 'i480' });
```

## Install

The components need two more peers than the middleware: `@exponentialcms/richtext` and `preact` (every Fresh
project has it).

```json
{
  "imports": {
    "@exponentialcms/client": "npm:@exponentialcms/client@^1.0.0",
    "@exponentialcms/richtext": "npm:@exponentialcms/richtext@^1.0.0",
    "@exponentialcms/deno-fresh": "npm:@exponentialcms/deno-fresh@^1.0.0",
    "@exponentialcms/deno-fresh/preact": "npm:@exponentialcms/deno-fresh@^1.0.0/preact"
  }
}
```

## Ask the query for the fields

`RichText` reads the stored XML of the field, and `links` when the server should resolve the links into the site
(Exponential 6.0.15 or later). `ExpImage` reads the variations of the aliases you name:

```ts
const PAGE = `query ($alias: String!) {
  node(urlAlias: $alias) {
    name
    ... on ng_article {
      body { xml links { urlId nodeId objectId href anchor } }
      image { alt variations(aliases: ["i480", "i1200"]) { alias url width height } }
    }
  }
}`;
console.log(PAGE.length > 0);
```

## In a route

Routes render on the server; functions such as `resolveLink` are fine there.

```ts
import { h } from 'preact';
import type { ImageValueLike } from '@exponentialcms/client';
import type { RichTextLink } from '@exponentialcms/richtext';
import { ExpImage, RichText } from '@exponentialcms/deno-fresh/preact';

export function ArticlePage(props: { body: { xml: string | null; links?: RichTextLink[] }; image: ImageValueLike | null }) {
  return h('article', null, [
    h(ExpImage, { image: props.image, alias: 'i1200', srcSetAliases: ['i480', 'i1200'], sizes: '100vw', loading: 'eager' }),
    h(RichText, {
      xml: props.body.xml,
      links: props.body.links,
      headingOffset: 1,
      resolveLink: (link) => (link.nodeId ? `/node/${link.nodeId}` : undefined),
      embed: (embed) => h('figure', { 'data-object': embed.objectId }),
    }),
  ]);
}
```

## In an island

Fresh serializes the props of an island into the page, and functions cannot be serialized. Pass the data (`xml`,
`links`, `image`) as props and set `resolveLink`, `embed` and the others inside the island. Everything in the props
is public: never pass anything that needs a key.

## `RichText`

| Prop | Type | Default | Description |
|---|---|---|---|
| `xml` | `string \| null` | none | The stored XML. `null`, `undefined` and `''` render nothing. |
| `document` | `RichTextDocument` | none | A tree parsed with `parseRichText()`; wins over `xml`. |
| `resolveLink` | `(attributes: LinkAttributes) => string \| null \| undefined` | none | The address of a link into the site. `undefined`: take it from `links`, then the link's own `href`; `null`: plain text. |
| `links` | `readonly RichTextLink[] \| null` | none | The `links` of the field from the GraphQL API. |
| `link` | `(props: { href, target?, title?, children }) => ComponentChildren` | an `<a>` | Your own link element. `href` has passed `safeHref`. |
| `embed` | `(attributes: EmbedAttributes, inline: boolean) => ComponentChildren` | nothing | An embedded object (an image, a video). |
| `custom` | `(name, attributes, children, inline: boolean) => ComponentChildren` | `<div data-custom>` / `<span data-custom>` | A custom tag. |
| `headingOffset` | `number` | `0` | Added to every heading level, at most `h6`. |

What it renders: `<p>` (with `class="text-left|right|center|justify"` for an aligned paragraph), `<h1>` to `<h6>`
(with the anchor as `id`), `<strong>`, `<em>`, `<br>`, `<ul>`/`<ol>`, `<table>` with `colspan`/`rowspan`, `<pre>` for
literal text, and anchors as `<a id>`.

## `ExpImage`

| Prop | Type | Default | Description |
|---|---|---|---|
| `image` | `ImageValueLike \| null` | (required) | The Image value: `{ alt, variations }`. |
| `alias` | `string` | (required) | The alias for `src`. |
| `srcSetAliases` | `string[]` | none | Aliases for `srcset`, each with its width. |
| `sizes` | `string` | none | Written only with a `srcset`. |
| `alt` | `string` | `''` | The alternative text when the image has none (an empty `alt` counts as none). |
| `loading` | `'lazy' \| 'eager'` | `'lazy'` | `eager` for the first image of a page. |
| `class` | `string` | none | The `class` attribute. |

`width` and `height` are written only as positive whole numbers, `decoding="async"` always. Nothing renders when
the alias was not asked for or its address is not safe.

## Security

- No `dangerouslySetInnerHTML`: `<script>` in content stays text, and Preact escapes every attribute.
- Link addresses pass `safeHref` of `@exponentialcms/richtext` (`http:`, `https:`, `mailto:`, `tel:`, paths and
  anchors); anything else becomes plain text. `target="_blank"` adds `rel="noopener noreferrer"`.
- Image addresses pass `safeImageUrl` of `@exponentialcms/client` (`http:`, `https:` or a path); `javascript:`,
  `data:` and `//other-host` render nothing. A `srcset` entry with spaces or commas is left out.

## Errors

`XmlParseError` of `@exponentialcms/richtext` is thrown during render when the XML does not parse; Fresh shows its
error page. To render the rest of the page anyway, parse with `parseRichText()` in the handler, catch the error
there, and pass `document`.
