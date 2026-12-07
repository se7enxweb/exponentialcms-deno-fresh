/**
 * Preact components for Fresh routes and islands: `RichText` renders a rich text (`ezxmltext`) as Preact elements, and
 * `ExpImage` renders an image alias as an `<img>` with its size, a `srcset` and lazy loading. Neither inserts an HTML
 * string (no `dangerouslySetInnerHTML`), so editors' markup cannot inject script.
 *
 *   import { ExpImage, RichText } from '@exponentialcms/deno-fresh/preact';
 *   <RichText xml={page.body.xml} headingOffset={1} />
 */

import { Fragment, h, type ComponentChild, type ComponentChildren, type VNode } from 'preact';
import { imageAttributes, type ImageValueLike } from '@exponentialcms/client';
import {
  hrefFromLinks,
  parseRichText,
  safeHref,
  type Block,
  type EmbedAttributes,
  type Inline,
  type LinkAttributes,
  type RichTextDocument,
  type RichTextLink,
} from '@exponentialcms/richtext';

/**
 * How `RichText` renders what belongs to your site: link addresses, your own link element, embedded objects, custom
 * tags, and the heading offset. Every function returns Preact children, never HTML strings.
 *
 * @example
 * ```ts
 * import { h } from 'preact';
 * import type { RichTextComponents } from '@exponentialcms/deno-fresh/preact';
 *
 * const components: RichTextComponents = {
 *   resolveLink: (l) => (l.nodeId ? `/node/${l.nodeId}` : undefined),
 *   embed: (e) => h('figure', { 'data-object': e.objectId }),
 *   custom: (name, _attributes, children, inline) => h(inline ? 'mark' : 'aside', { 'data-tag': name }, children),
 *   headingOffset: 1,
 * };
 * ```
 */
export interface RichTextComponents {
  /** The address of a link into the site (url_id, node_id, object_id); undefined: `links`, then its href; null: no link. */
  resolveLink?: ((attributes: LinkAttributes) => string | null | undefined) | undefined;
  /**
   * The links of the field as the GraphQL API answers them (`body { xml links { urlId nodeId objectId href anchor } }`,
   * Exponential 6.0.15 or later): a link `resolveLink` does not resolve takes its address from here.
   */
  links?: readonly RichTextLink[] | null | undefined;
  /** Your own link element; default: `<a>`. The `href` has passed `safeHref`. */
  link?: ((props: { href: string; target?: string; title?: string; children: ComponentChildren }) => ComponentChildren) | undefined;
  /** An embedded object (an image, a video); default: nothing. */
  embed?: ((attributes: EmbedAttributes, inline: boolean) => ComponentChildren) | undefined;
  /** A custom tag; default: `<div data-custom>` or `<span data-custom>` with its content. */
  custom?: ((name: string, attributes: Record<string, string>, children: ComponentChildren, inline: boolean) => ComponentChildren) | undefined;
  /** Added to every heading level (the page has its own h1); at most h6. */
  headingOffset?: number | undefined;
}

/**
 * The props of `RichText`: the stored XML (`xml`) or a parsed tree (`document`, which wins), and every option of
 * {@link RichTextComponents}.
 *
 * @example
 * ```ts
 * import { parseRichText } from '@exponentialcms/richtext';
 * import type { RichTextProps } from '@exponentialcms/deno-fresh/preact';
 *
 * const props: RichTextProps = { document: parseRichText('<section><paragraph>Hi</paragraph></section>'), headingOffset: 1 };
 * ```
 */
export interface RichTextProps extends RichTextComponents {
  /** The stored XML (the field xml of RichText); `null`, `undefined` or `''` render nothing. */
  xml?: string | null | undefined;
  document?: RichTextDocument | undefined;
}

const fragment = (children: ComponentChildren): VNode => h(Fragment, null, children);

function inline(nodes: Inline[], c: RichTextComponents): ComponentChild[] {
  return nodes.map((node): ComponentChild => {
    switch (node.type) {
      case 'text':
        return fragment(node.value);
      case 'strong':
        return h('strong', null, inline(node.children, c));
      case 'emphasis':
        return h('em', null, inline(node.children, c));
      case 'break':
        return h('br', null);
      case 'anchor':
        return node.name ? h('a', { id: node.name }) : fragment(null);
      case 'link': {
        const children = inline(node.children, c);
        let resolved = c.resolveLink ? c.resolveLink(node.attributes) : undefined;
        if (resolved === undefined) resolved = hrefFromLinks(node.attributes, c.links);
        const raw = resolved === undefined ? (node.attributes.href ?? null) : resolved;
        const href = safeHref(raw && node.attributes.anchor && !raw.includes('#') ? `${raw}#${node.attributes.anchor}` : raw);
        if (href === null) return fragment(children);
        const props: { href: string; target?: string; title?: string; children: ComponentChildren } = { href, children };
        if (node.attributes.target === '_blank') props.target = '_blank';
        if (node.attributes.title) props.title = node.attributes.title;
        if (c.link) return fragment(c.link(props));
        return h('a', { href, target: props.target, rel: props.target ? 'noopener noreferrer' : undefined, title: props.title }, children);
      }
      case 'embed':
        return fragment(c.embed?.(node.attributes, true) ?? null);
      case 'custom': {
        const children = inline(node.children, c);
        return fragment(c.custom ? c.custom(node.name, node.attributes, children, true) : h('span', { 'data-custom': node.name }, children));
      }
    }
  });
}

function blocks(nodes: Block[], c: RichTextComponents): ComponentChild[] {
  return nodes.map((node): ComponentChild => {
    switch (node.type) {
      case 'paragraph':
        // an aligned paragraph gets its class; any other gets no class attribute
        return h('p', node.align && /^(left|right|center|justify)$/.test(node.align) ? { class: `text-${node.align}` } : null, inline(node.children, c));
      case 'heading': {
        const level = Math.min(6, Math.max(1, node.level + (c.headingOffset ?? 0)));
        return h(`h${level}`, { id: node.anchor }, inline(node.children, c));
      }
      case 'list':
        return h(node.ordered ? 'ol' : 'ul', null, node.items.map((item) => h('li', null, blocks(item, c))));
      case 'table':
        return h('table', null, [
          node.caption ? h('caption', null, node.caption) : fragment(null),
          h('tbody', null, node.rows.map((row) =>
            h('tr', null, row.map((cell) => h(cell.header ? 'th' : 'td', { colSpan: cell.colspan, rowSpan: cell.rowspan }, blocks(cell.children, c)))))),
        ]);
      case 'literal':
        return h('pre', null, node.value);
      case 'embed':
        return fragment(c.embed?.(node.attributes, false) ?? null);
      case 'custom': {
        const children = blocks(node.children, c);
        return fragment(c.custom ? c.custom(node.name, node.attributes, children, false) : h('div', { 'data-custom': node.name }, children));
      }
    }
  });
}

/**
 * Renders a rich text (`ezxmltext`) as Preact elements, never as an HTML string: editors' markup cannot inject
 * script, link addresses pass `safeHref` (`javascript:` and the like become plain text), `target="_blank"` links get
 * `rel="noopener noreferrer"`, and embeds and custom tags render through your components. Works in Fresh routes
 * (server-rendered) and in islands. Malformed XML throws `XmlParseError` of `@exponentialcms/richtext` during render.
 *
 * @param props - See {@link RichTextProps}.
 *
 * @example
 * ```ts
 * import { h } from 'preact';
 * import type { RichTextLink } from '@exponentialcms/richtext';
 * import { RichText } from '@exponentialcms/deno-fresh/preact';
 *
 * export function Body({ xml, links }: { xml: string | null; links?: RichTextLink[] }) {
 *   return h(RichText, { xml, links, headingOffset: 1, resolveLink: (l) => (l.nodeId ? `/node/${l.nodeId}` : undefined) });
 * }
 * ```
 */
export function RichText(props: RichTextProps): VNode {
  const document = props.document ?? parseRichText(props.xml);
  return h(Fragment, null, blocks(document.children, props));
}

/**
 * The props of `ExpImage`.
 *
 * @example
 * ```ts
 * import type { ExpImageProps } from '@exponentialcms/deno-fresh/preact';
 *
 * const props: ExpImageProps = { image: null, alias: 'i1200', srcSetAliases: ['i480', 'i1200'], sizes: '100vw', loading: 'eager', class: 'hero', alt: 'Photo' };
 * ```
 */
export interface ExpImageProps {
  image: ImageValueLike | null | undefined;
  /** The alias to show (one of the variations asked for). */
  alias: string;
  /** Aliases for srcset, by width (the variations asked for). */
  srcSetAliases?: string[] | undefined;
  sizes?: string | undefined;
  class?: string | undefined;
  /** Default: lazy. */
  loading?: 'lazy' | 'eager' | undefined;
  /** Alternative text when the image has none (default ''). */
  alt?: string | undefined;
}

/**
 * An `<img>` of one image alias, with its `width` and `height`, a `srcset` of other aliases by width (with `sizes`),
 * `loading="lazy"` (unless `eager`) and `decoding="async"`. Renders nothing when the alias was not asked for or its
 * address is not safe (`javascript:`, `data:`, another host by `//`). Built on `imageAttributes()` of
 * `@exponentialcms/client`. Ask the query for the aliases: `image { alt variations(aliases: ["i480", "i1200"]) {
 * alias url width height } }`.
 *
 * @param props - See {@link ExpImageProps}.
 *
 * @example
 * ```ts
 * import { h } from 'preact';
 * import type { ImageValueLike } from '@exponentialcms/client';
 * import { ExpImage } from '@exponentialcms/deno-fresh/preact';
 *
 * export function Teaser({ image }: { image: ImageValueLike | null }) {
 *   return h(ExpImage, { image, alias: 'i480', srcSetAliases: ['i480', 'i1200'], sizes: '(min-width: 800px) 50vw, 100vw' });
 * }
 * ```
 */
export function ExpImage(props: ExpImageProps): ComponentChild {
  const options: { srcSetAliases?: string[]; sizes?: string; alt?: string } = {};
  if (props.srcSetAliases) options.srcSetAliases = props.srcSetAliases;
  if (props.sizes) options.sizes = props.sizes;
  if (props.alt !== undefined) options.alt = props.alt;
  const img = imageAttributes(props.image, props.alias, options);
  if (!img) return null;
  return h('img', {
    src: img.src,
    alt: img.alt,
    width: img.width,
    height: img.height,
    srcset: img.srcset,
    sizes: img.sizes,
    class: props.class,
    loading: props.loading === 'eager' ? 'eager' : 'lazy',
    decoding: 'async',
  });
}
