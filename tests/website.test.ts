import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractWebsite, generateWebsiteWireframeArtifact, normalizeWebsiteUrl, standaloneWebsiteUrl } from '../src/website';
import { parseArtifact, serializeArtifact } from '../src/serialization';
import { buildGeneratedReplacementPreview } from '../src/project';
import { createArtifact } from '../src/scene';

const customerServiceHtml = readFileSync(new URL('../examples/customer-service.html', import.meta.url), 'utf8');

describe('website URL detection', () => {
  it('detects a URL-only prompt and normalizes the scheme', () => {
    expect(standaloneWebsiteUrl('example.com/help')).toBe('https://example.com/help');
    expect(standaloneWebsiteUrl('https://example.com/help?q=1')).toBe('https://example.com/help?q=1');
    expect(standaloneWebsiteUrl('localhost:3000')).toBe('http://localhost:3000/');
    expect(standaloneWebsiteUrl('example.com:8080/help')).toBe('https://example.com:8080/help');
    expect(normalizeWebsiteUrl('/examples/customer-service.html', 'http://localhost:5173/')).toBe('http://localhost:5173/examples/customer-service.html');
    expect(standaloneWebsiteUrl('wireframe example.com/help')).toBeNull();
    expect(standaloneWebsiteUrl('not a url')).toBeNull();
  });

  it('rejects non-http schemes and credentialed URLs', () => {
    expect(() => normalizeWebsiteUrl('file:///tmp/page.html')).toThrow('Only http and https');
    expect(() => normalizeWebsiteUrl('https://user:secret@example.com')).toThrow('must not include credentials');
  });
});

describe('website extraction', () => {
  it('rejects empty HTML instead of inventing a page', () => {
    expect(() => extractWebsite('   ', 'https://empty.example.com')).toThrow('Website HTML is empty');
  });

  it('extracts semantic page structure from HTML', () => {
    const site = extractWebsite(customerServiceHtml, 'https://help.example.com');

    expect(site.title).toBe('Customer service · Service desk');
    expect(site.lede).toBe('');
    expect(site.headings).toContainEqual({ level: 1, text: 'Service desk' });
    expect(site.inputs).toContain('Search customer service topics');
    expect(site.actions).toEqual(expect.arrayContaining(['Orders', 'Returns', 'Product care']));
    expect(site.cards).toEqual(expect.arrayContaining([
      { title: 'Track your order', text: 'Find your tracking link and delivery updates.' },
      { title: 'Start a return', text: 'Check what you need before sending it back.' },
      { title: 'Care for your item', text: 'Keep it looking its best, from day one.' }
    ]));
  });
});

describe('website wireframe generation', () => {
  it('creates an editable semantic desktop wireframe', () => {
    const artifact = generateWebsiteWireframeArtifact(customerServiceHtml, 'https://help.example.com');
    const roles = artifact.nodes.map((node) => node.role);
    const labels = artifact.nodes.map((node) => node.label);

    expect(artifact.kind).toBe('ui-wireframe');
    expect(artifact.template).toBe('desktop');
    expect(artifact.metadata.sourceUrl).toBe('https://help.example.com/');
    expect(artifact.metadata.createdBy).toBe('agent');
    expect(roles).toEqual(expect.arrayContaining(['browser.url', 'navigation.brand', 'doc.title', 'input', 'button', 'card']));
    expect(labels).toEqual(expect.arrayContaining(['Service desk', 'Search customer service topics', 'Track your order', 'Start a return']));
    expect(artifact.nodes.some((node) => node.role === 'doc.paragraph' && node.parentId)).toBe(true);
  });

  it('round-trips through compact serialization', () => {
    const artifact = generateWebsiteWireframeArtifact(customerServiceHtml, 'https://help.example.com');
    const restored = parseArtifact(serializeArtifact(artifact));

    expect(restored.title).toBe(artifact.title);
    expect(restored.nodes).toHaveLength(artifact.nodes.length);
    expect(restored.metadata.sourceUrl).toBe('https://help.example.com/');
    expect(restored.nodes.find((node) => node.label === 'Track your order')?.role).toBe('doc.section');
  });

  it('keeps hero actions out of the media placeholder', () => {
    const html = '<html><head><title>Media site</title></head><body><h1>Hero</h1><img alt="Product screenshot"><a class="button" href="/start">Get started</a><a class="button" href="/docs">Read docs</a></body></html>';
    const artifact = generateWebsiteWireframeArtifact(html, 'https://media.example.com');
    const image = artifact.nodes.find((node) => node.primitive === 'image');
    const buttons = artifact.nodes.filter((node) => node.role === 'button');

    expect(image).toBeDefined();
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      const intersects = image != null
        && button.bounds.x < image.bounds.x + image.bounds.width
        && button.bounds.x + button.bounds.width > image.bounds.x
        && button.bounds.y < image.bounds.y + image.bounds.height
        && button.bounds.y + button.bounds.height > image.bounds.y;
      expect(intersects).toBe(false);
    }
  });

  it('describes replacement as a website import in the preview boundary', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    const generated = generateWebsiteWireframeArtifact(customerServiceHtml, 'https://help.example.com');
    const preview = buildGeneratedReplacementPreview(base, generated);

    expect(preview.recognizedInput.join(' ')).toContain('website URL');
    expect(preview.inferredActions.join(' ')).toContain('website wireframe');
    expect(preview.note).toContain('website wireframe');
  });
});
