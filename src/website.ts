import { allocateNodeId, createArtifact, makeNode } from './scene';
import type { Artifact, Primitive, SceneNode } from './types';

export interface WebsiteExtraction {
  url: string;
  title: string;
  lede: string;
  navigation: string[];
  headings: Array<{ level: number; text: string }>;
  actions: string[];
  inputs: string[];
  images: string[];
  cards: Array<{ title: string; text: string }>;
  footer: string;
}

interface HtmlElement {
  type: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
  parent?: HtmlElement;
}

interface HtmlText {
  type: 'text';
  text: string;
}

type HtmlNode = HtmlElement | HtmlText;

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const HEADING_TAGS = new Set(['h1', 'h2', 'h3']);
const IGNORED_TEXT_TAGS = new Set(['script', 'style', 'svg', 'noscript', 'template']);
const MAX_HTML_LENGTH = 2_000_000;

export function standaloneWebsiteUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!/^((https?:\/\/)?((localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9-]+\.)+[a-z]{2,})(:\d+)?)([/?#][^\s]*)?)$/i.test(trimmed)) return null;
  try {
    return normalizeWebsiteUrl(trimmed);
  } catch {
    return null;
  }
}

export function normalizeWebsiteUrl(input: string, baseUrl?: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('A website URL is required.');
  const local = /^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]|$)/i.test(trimmed);
  const relative = /^\.{0,2}\//.test(trimmed);
  const bareHostWithPort = /^[a-z0-9.-]+:\d+([/?#]|$)/i.test(trimmed);
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !local && !bareHostWithPort;
  const withScheme = relative || hasScheme ? trimmed : `${local ? 'http' : 'https'}://${trimmed}`;
  const parsed = new URL(withScheme, baseUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only http and https websites can be imported.');
  if (parsed.username || parsed.password) throw new Error('Website URLs must not include credentials.');
  return parsed.toString();
}

export async function fetchWebsiteHtml(url: string): Promise<{ html: string; finalUrl: string }> {
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Website request failed with HTTP ${response.status}.`);
  const html = await response.text();
  if (!html.trim()) throw new Error('Website response was empty.');
  if (html.length > MAX_HTML_LENGTH) throw new Error('Website HTML is too large to import safely.');
  return { html, finalUrl: response.url || url };
}

export function extractWebsite(html: string, url: string): WebsiteExtraction {
  if (!html.trim()) throw new Error('Website HTML is empty.');
  if (html.length > MAX_HTML_LENGTH) throw new Error('Website HTML is too large to import safely.');
  const normalizedUrl = normalizeWebsiteUrl(url);
  const root = parseHtml(html);
  const body = findAll(root, (element) => element.tag === 'body')[0] ?? root;
  const titleElement = findAll(root, (element) => element.tag === 'title')[0];
  const headings = uniqueStrings(
    findAll(body, (element) => HEADING_TAGS.has(element.tag))
      .map((element) => ({ level: Number(element.tag.slice(1)), text: compactText(textContent(element), 96) }))
      .filter((heading) => heading.text)
      .map((heading) => `${heading.level}|${heading.text}`),
    12
  ).map((entry) => {
    const [level, ...text] = entry.split('|');
    return { level: Number(level), text: text.join('|') };
  });

  const title = compactText(textContent(titleElement), 80) || headings.find((heading) => heading.level === 1)?.text || hostnameTitle(normalizedUrl);
  const description = findAll(root, (element) => element.tag === 'meta')
    .find((element) => element.attrs.name?.toLowerCase() === 'description' || element.attrs.property?.toLowerCase() === 'og:description')?.attrs.content ?? '';
  const lede = compactText(description, 150) || firstLede(body);
  const navigation = navigationLabels(body);
  const actions = uniqueStrings([
    ...findAll(body, (element) => element.tag === 'button').map((element) => compactText(textContent(element), 48)),
    ...findAll(body, (element) => element.tag === 'a' && isActionLink(element)).map((element) => compactText(textContent(element), 48))
  ], 8);
  const inputs = uniqueStrings(
    findAll(body, (element) => element.tag === 'input' || element.tag === 'textarea' || element.tag === 'select')
      .map(inputLabel)
      .filter(Boolean),
    5
  );
  const images = uniqueStrings(
    findAll(body, (element) => element.tag === 'img')
      .map((element) => compactText(element.attrs['aria-label'] || element.attrs.alt || 'Image', 56)),
    4
  );
  const cards = extractCards(body);
  const footerElement = findAll(body, (element) => element.tag === 'footer')[0];

  return {
    url: normalizedUrl,
    title,
    lede,
    navigation,
    headings,
    actions,
    inputs,
    images,
    cards,
    footer: footerElement ? compactText(textContent(footerElement), 140) : ''
  };
}

export function generateWebsiteWireframeArtifact(html: string, url: string): Artifact {
  return artifactFromWebsite(extractWebsite(html, url));
}

function artifactFromWebsite(site: WebsiteExtraction): Artifact {
  const artifact = createArtifact('desktop', site.title, true);
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.prompt = site.url;
  artifact.metadata.sourceUrl = site.url;
  artifact.metadata.importedFrom = 'website-html';

  const add = (
    role: string,
    label: string,
    x: number,
    y: number,
    width: number,
    height: number,
    primitive: Primitive = 'box',
    confidence = 0.82,
    parentId: string | null = null
  ): SceneNode => {
    const node = makeNode(allocateNodeId(artifact), primitive, { x, y, width, height }, {
      role,
      label,
      parentId,
      source: 'agent',
      confidence,
      zIndex: parentId ? 11 : 10
    });
    artifact.nodes.push(node);
    return node;
  };

  add('browser.url', displayUrl(site.url), 120, 8, 760, 24, 'text', 0.95);
  add('navigation.brand', site.title, 64, 56, 280, 28, 'text', 0.86);
  site.navigation.slice(0, 5).forEach((label, index) => {
    add('navigation', label, 760 + index * 122, 58, 112, 24, 'text', 0.78);
  });

  const hasMedia = site.images.length > 0;
  const copyWidth = hasMedia ? 680 : 920;
  let y = 136;
  const hero = site.headings.find((heading) => heading.level === 1)?.text ?? site.title;
  add('doc.title', hero, 64, y, copyWidth, 54, 'text', 0.9);
  y += 66;
  if (site.lede) {
    add('doc.paragraph', site.lede, 64, y, copyWidth, 58, 'text', 0.74);
    y += 70;
  }
  if (hasMedia) {
    add('image', site.images[0], 840, 136, 536, 240, 'image', 0.76);
  }

  y = Math.max(y + 8, 276);
  for (const label of site.inputs.slice(0, 2)) {
    add('input', label, 64, y, 620, 48, 'box', 0.86);
    y += 62;
  }

  if (site.actions.length > 0) {
    let x = 64;
    let rowY = y;
    const actionMaxX = hasMedia ? 800 : 1376;
    for (const label of site.actions.slice(0, 6)) {
      const width = Math.min(184, Math.max(96, 56 + label.length * 6));
      if (x + width > actionMaxX) {
        x = 64;
        rowY += 52;
      }
      add('button', label, x, rowY, width, 40, 'box', 0.8);
      x += width + 16;
    }
    y = rowY + 58;
  }

  y = Math.max(y + 12, hasMedia ? 400 : 356);
  if (site.cards.length > 0) {
    const cards = site.cards.slice(0, 6);
    const gap = 24;
    const cardWidth = (1312 - gap * 2) / 3;
    cards.forEach((card, index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const cardY = y + row * 196;
      const cardNode = add('card', '', 64 + column * (cardWidth + gap), cardY, cardWidth, 172, 'box', 0.8);
      add('doc.section', card.title, cardNode.bounds.x + 18, cardY + 18, cardWidth - 36, 30, 'text', 0.78, cardNode.id);
      if (card.text) {
        add('doc.paragraph', card.text, cardNode.bounds.x + 18, cardY + 58, cardWidth - 36, 76, 'text', 0.7, cardNode.id);
      }
    });
    y += Math.ceil(cards.length / 3) * 196;
  } else {
    const sections = site.headings.filter((heading) => heading.level > 1).slice(0, 4);
    for (const section of sections) {
      add('section', section.text, 64, y, 1312, 120, 'box', 0.68);
      y += 144;
    }
  }

  const contentMain = artifact.nodes.find((node) => node.role === 'content.main');
  const footerRegion = artifact.nodes.find((node) => node.role === 'footer');
  const contentBottom = Math.max(820, y + 40);
  if (contentMain) contentMain.bounds.height = contentBottom - contentMain.bounds.y;
  if (footerRegion) {
    footerRegion.bounds.y = contentBottom;
    footerRegion.bounds.height = 80;
    if (site.footer) add('footer', site.footer, 64, contentBottom + 24, 1000, 32, 'text', 0.72);
  }

  return artifact;
}

function parseHtml(input: string): HtmlElement {
  const html = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*$/gi, '');
  const root: HtmlElement = { type: 'element', tag: 'root', attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];
  const tokens = html.match(/<\/?[a-zA-Z][^<>]*>|[^<]+/g) ?? [];

  for (const token of tokens) {
    const parent = stack[stack.length - 1];
    if (token.startsWith('</')) {
      const tag = token.slice(2, -1).trim().split(/\s+/)[0]?.toLowerCase();
      if (!tag) continue;
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index].tag === tag) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    if (token.startsWith('<')) {
      const element = parseElementToken(token);
      if (!element) continue;
      element.parent = parent;
      parent.children.push(element);
      const selfClosing = /\/\s*>$/.test(token) || VOID_TAGS.has(element.tag);
      if (!selfClosing) stack.push(element);
      continue;
    }
    parent.children.push({ type: 'text', text: token });
  }
  return root;
}

function parseElementToken(token: string): HtmlElement | null {
  const match = /^<\s*([a-zA-Z][\w:-]*)([\s\S]*?)\/?>$/.exec(token);
  if (!match) return null;
  const [, tag, attrSource] = match;
  const attrs: Record<string, string> = {};
  const attrPattern = /([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
  for (const attrMatch of attrSource.matchAll(attrPattern)) {
    const name = attrMatch[1].toLowerCase();
    const rawValue = attrMatch[2] ?? '';
    attrs[name] = decodeEntities(rawValue.replace(/^['"]|['"]$/g, ''));
  }
  return { type: 'element', tag: tag.toLowerCase(), attrs, children: [] };
}

function findAll(root: HtmlElement, predicate: (element: HtmlElement) => boolean): HtmlElement[] {
  const matches: HtmlElement[] = [];
  const visit = (node: HtmlNode): void => {
    if (node.type !== 'element') return;
    if ('hidden' in node.attrs || node.attrs['aria-hidden']?.toLowerCase() === 'true') return;
    if (predicate(node)) matches.push(node);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return matches;
}

function textContent(node: HtmlNode | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.text;
  if (IGNORED_TEXT_TAGS.has(node.tag)) return '';
  return node.children.map((child) => textContent(child)).join(' ');
}

function navigationLabels(root: HtmlElement): string[] {
  const navigation = findAll(root, (element) => element.tag === 'nav');
  const labels = navigation.flatMap((nav) => findAll(nav, (element) => element.tag === 'a').map((link) => compactText(textContent(link), 40)));
  if (labels.length > 0) return uniqueStrings(labels, 6);
  const header = findAll(root, (element) => element.tag === 'header')[0];
  if (!header) return [];
  return uniqueStrings(findAll(header, (element) => element.tag === 'a').map((link) => compactText(textContent(link), 40)), 5);
}

function isActionLink(element: HtmlElement): boolean {
  const role = element.attrs.role?.toLowerCase() ?? '';
  const className = element.attrs.class?.toLowerCase() ?? '';
  return role === 'button' || /\b(btn|button|cta)\b/.test(className);
}

function inputLabel(element: HtmlElement): string {
  const type = element.attrs.type?.toLowerCase() ?? 'text';
  if (element.tag === 'input' && (type === 'hidden' || type === 'submit' || type === 'button' || type === 'checkbox' || type === 'radio')) return '';
  const label = element.attrs['aria-label'] || element.attrs.placeholder || element.attrs.name || element.attrs.id;
  if (label) return compactText(label, 56);
  if (type === 'search') return 'Search';
  if (element.tag === 'select') return 'Select';
  if (element.tag === 'textarea') return 'Text area';
  return 'Input';
}

function firstLede(root: HtmlElement): string {
  const paragraph = findAll(root, (element) => {
    if (element.tag !== 'p') return false;
    let parent = element.parent;
    while (parent) {
      if (parent.tag === 'nav' || parent.tag === 'footer' || parent.tag === 'details' || parent.tag === 'article' || parent.tag === 'aside') return false;
      parent = parent.parent;
    }
    return textContent(element).trim().length >= 32;
  })[0];
  return paragraph ? compactText(textContent(paragraph), 150) : '';
}

function extractCards(root: HtmlElement): Array<{ title: string; text: string }> {
  const cards = findAll(root, (element) => {
    if (element.tag === 'article' || element.tag === 'details') return true;
    const className = element.attrs.class?.toLowerCase() ?? '';
    if (/\b(cards|card-container|card-list|card-grid|card-wrapper)\b/.test(className)) return false;
    return /\b(card|tile|panel)\b/.test(className);
  });
  const output: Array<{ title: string; text: string }> = [];
  const seen = new Set<string>();
  for (const card of cards) {
    const titleElement = firstElement(card, (element) => HEADING_TAGS.has(element.tag) || element.tag === 'h4' || element.tag === 'strong');
    const title = compactText(textContent(titleElement), 72);
    if (!title || seen.has(title)) continue;
    seen.add(title);
    const detailElement = firstElement(card, (element) => element.tag === 'small')
      ?? firstElement(card, (element) => element.tag === 'p' && element !== titleElement);
    const detail = compactText(textContent(detailElement), 120);
    output.push({ title, text: detail === title ? '' : detail });
    if (output.length >= 6) break;
  }
  return output;
}

function firstElement(root: HtmlElement, predicate: (element: HtmlElement) => boolean): HtmlElement | undefined {
  return findAll(root, predicate)[0];
}

function uniqueStrings(values: string[], limit: number): string[] {
  const output: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const cleaned = compactText(value, 120);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    output.push(cleaned);
    if (output.length >= limit) break;
  }
  return output;
}

function compactText(text: string, maxLength: number): string {
  const cleaned = decodeEntities(text).replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  const truncated = cleaned.slice(0, maxLength - 1);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${truncated.slice(0, lastSpace > maxLength * 0.55 ? lastSpace : maxLength - 1).trimEnd()}…`;
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (entity, body: string) => {
    const key = body.toLowerCase();
    if (key.startsWith('#x')) return String.fromCodePoint(Number.parseInt(key.slice(2), 16) || 0xfffd);
    if (key.startsWith('#')) return String.fromCodePoint(Number.parseInt(key.slice(1), 10) || 0xfffd);
    return named[key] ?? entity;
  });
}

function hostnameTitle(url: string): string {
  const hostname = new URL(url).hostname.replace(/^www\./, '');
  return hostname || 'Imported website';
}

function displayUrl(url: string): string {
  const parsed = new URL(url);
  const path = `${parsed.hostname}${parsed.pathname}`.replace(/\/$/, '');
  return compactText(path || parsed.hostname, 96);
}
