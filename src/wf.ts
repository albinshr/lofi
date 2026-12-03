import { hasEdgeEndpointCycle } from './geometry';
import { hydrateCompactArtifact, type CompactArtifact, type CompactEdge, type CompactNode } from './serialization';
import type { Artifact, Intent, Point, Primitive, SceneEdge, SceneNode, Source, Status } from './types';

const HEADER = '!wf 1';
const PRIMITIVES = new Set<Primitive>(['box', 'ellipse', 'diamond', 'parallelogram', 'document', 'database', 'text', 'image', 'path', 'group']);
const SOURCES = new Set<Source>(['user', 'agent', 'template']);
const STATUSES = new Set<Status>(['draft', 'proposed', 'refined']);
const INTENTS = new Set<Intent>(['artifact', 'command', 'parameter', 'target', 'context', 'unknown']);
const KINDS = new Set<Artifact['kind']>(['ui-wireframe', 'architecture', 'flow', 'design-doc', 'ai-rd-system', 'mixed']);
const TEMPLATES = new Set<Artifact['template']>(['mobile', 'tablet', 'desktop', 'design']);
const OMITTED_METADATA = new Set(['nextNode', 'nextEdge', 'approvedVersionId']);
const NOTE_STATUSES = new Set(['open', 'queued', 'interpreting', 'preview-ready', 'applied', 'dismissed', 'stale']);

type OptionEntries = Array<[string, string]>;

export function serializeWf(artifact: Artifact): string {
  const metadata = Object.entries(artifact.metadata)
    .filter(([key, value]) => value !== undefined && !OMITTED_METADATA.has(key) && !(value === 'user' && (key === 'createdBy' || key === 'updatedBy')))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => option(key, primitiveText(value as string | number)));
  const artifactFields = [
    'a',
    artifact.id,
    artifact.kind,
    artifact.template,
    artifact.status,
    formatNumber(artifact.rev),
    artifact.title,
    ...metadata
  ];
  const defaults = sharedObjectDefaults(artifact);
  const lines = [HEADER, artifactFields.map(escapeField).join('|')];
  const defaultEntries = (Object.entries(defaults) as Array<[string, string | number]>).map(([key, value]) => option(key, primitiveText(value)));
  if (defaultEntries.length > 0) lines.push(`d|${defaultEntries.map(escapeField).join('|')}`);

  for (const node of artifact.nodes) {
    lines.push([
      'n',
      node.id,
      node.primitive,
      formatNumber(node.bounds.x),
      formatNumber(node.bounds.y),
      formatNumber(node.bounds.width),
      formatNumber(node.bounds.height),
      node.role === 'unknown' ? '' : node.role,
      node.label,
      node.parentId ?? '',
      node.zIndex === 10 ? '' : formatNumber(node.zIndex),
      ...nodeOptions(node, defaults)
    ].map(escapeField).join('|'));
  }

  for (const edge of artifact.edges) {
    lines.push([
      'e',
      edge.id,
      edge.kind,
      endpointRef(edge.fromId, edge.from),
      endpointRef(edge.toId, edge.to),
      edge.role === 'unknown' ? '' : edge.role,
      edge.label,
      ...edgeOptions(edge, defaults)
    ].map(escapeField).join('|'));
  }

  for (const note of artifact.intentNotes ?? []) {
    const options: string[] = [];
    if (note.resolution?.rev !== undefined) options.push(option('resolvedRev', formatNumber(note.resolution.rev)));
    if (note.resolution?.versionId !== undefined) options.push(option('version', note.resolution.versionId));
    if (note.resolution?.summary !== undefined) options.push(option('outcome', note.resolution.summary));
    if (note.resolution?.confidence !== undefined) options.push(option('confidence', formatNumber(note.resolution.confidence)));
    lines.push([
      'c',
      note.id,
      note.status,
      formatNumber(note.createdRev),
      note.targetIds.map(encodeTargetId).join(','),
      note.anchor ? anchorText(note.anchor) : '',
      note.body,
      ...options
    ].map(escapeField).join('|'));
  }

  return `${lines.join('\n')}\n`;
}

export function parseWf(input: string): Artifact {
  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/);
  let headerSeen = false;
  let artifactParts: string[] | null = null;
  const defaultOptionFields: string[] = [];
  const nodeLines: Array<{ parts: string[]; line: number }> = [];
  const edgeLines: Array<{ parts: string[]; line: number }> = [];
  const noteLines: Array<{ parts: string[]; line: number }> = [];

  for (const [index, rawLine] of lines.entries()) {
    const lineNumber = index + 1;
    if (!rawLine.trim() || rawLine.startsWith('#')) continue;
    if (!headerSeen) {
      if (rawLine !== HEADER) throw new Error(`.wf files must start with ${HEADER}`);
      headerSeen = true;
      continue;
    }
    const parts = splitEscaped(rawLine).map(unescapeField);
    if (parts[0] === 'a') {
      if (artifactParts) throw new Error(`.wf line ${lineNumber}: duplicate artifact record`);
      artifactParts = parts;
    } else if (parts[0] === 'd') {
      defaultOptionFields.push(...parts.slice(1));
    } else if (parts[0] === 'n') {
      nodeLines.push({ parts, line: lineNumber });
    } else if (parts[0] === 'e') {
      edgeLines.push({ parts, line: lineNumber });
    } else if (parts[0] === 'c') {
      noteLines.push({ parts, line: lineNumber });
    } else {
      throw new Error(`.wf line ${lineNumber}: unknown record type ${parts[0]}`);
    }
  }

  if (!headerSeen) throw new Error(`.wf files must start with ${HEADER}`);
  if (!artifactParts) throw new Error('.wf file is missing an artifact record');
  if (artifactParts.length < 7) throw new Error('.wf artifact record is incomplete');
  const [, id, kind, template, status, revText, title, ...artifactOptionFields] = artifactParts;
  if (!id) throw new Error('.wf artifact id is empty');
  if (!KINDS.has(kind as Artifact['kind'])) throw new Error(`.wf artifact kind is invalid: ${kind}`);
  if (!TEMPLATES.has(template as Artifact['template'])) throw new Error(`.wf artifact template is invalid: ${template}`);
  if (status !== 'draft' && status !== 'ready') throw new Error(`.wf artifact status is invalid: ${status}`);
  const rev = finiteNumber(revText, 'artifact revision');
  const metadata: Record<string, string | number> = {};
  for (const [key, value] of parseOptions(artifactOptionFields, 'artifact')) {
    metadata[key] = numericText(value) ? Number(value) : value;
  }

  const defaults = parseOptions(defaultOptionFields, 'defaults');
  const compact: CompactArtifact = {
    id,
    kind: kind as Artifact['kind'],
    template: template as Artifact['template'],
    title,
    status,
    rev,
    nodes: nodeLines.map(({ parts, line }) => parseNode(parts, defaults, line)),
    edges: edgeLines.map(({ parts, line }) => parseEdge(parts, defaults, line)),
    metadata
  };
  if (noteLines.length > 0) compact.intentNotes = noteLines.map(({ parts, line }) => parseNote(parts, line));
  const artifact = hydrateCompactArtifact(compact);
  validateWfArtifact(artifact);
  return artifact;
}

function parseNode(parts: string[], defaults: OptionEntries, line: number): CompactNode {
  if (parts.length < 11) throw new Error(`.wf line ${line}: node record is incomplete`);
  const [, id, primitive, xText, yText, widthText, heightText, role, label, parentId, zIndexText, ...optionFields] = parts;
  if (!id) throw new Error(`.wf line ${line}: node id is empty`);
  if (!PRIMITIVES.has(primitive as Primitive)) throw new Error(`.wf line ${line}: invalid node primitive ${primitive}`);
  const width = finiteNumber(widthText, `.wf line ${line} width`);
  const height = finiteNumber(heightText, `.wf line ${line} height`);
  if (width < 1e-12 || height < 1e-12) throw new Error(`.wf line ${line}: node width and height must be positive`);
  const node: CompactNode = {
    id,
    primitive,
    bounds: {
      x: finiteNumber(xText, `.wf line ${line} x`),
      y: finiteNumber(yText, `.wf line ${line} y`),
      width,
      height
    }
  };
  if (role) node.role = role;
  if (label) node.label = label;
  if (parentId) node.parentId = parentId;
  if (zIndexText) node.zIndex = finiteNumber(zIndexText, `.wf line ${line} zIndex`);
  applyObjectOptions(node, [...defaults, ...parseOptions(optionFields, `.wf line ${line}`)], true, line);
  return node;
}

function parseEdge(parts: string[], defaults: OptionEntries, line: number): CompactEdge {
  if (parts.length < 7) throw new Error(`.wf line ${line}: edge record is incomplete`);
  const [, id, kind, fromRef, toRef, role, label, ...optionFields] = parts;
  if (!id) throw new Error(`.wf line ${line}: edge id is empty`);
  if (kind !== 'line' && kind !== 'arrow') throw new Error(`.wf line ${line}: invalid edge kind ${kind}`);
  const edge: CompactEdge = { id, kind };
  const from = endpointParts(fromRef, line, 'from');
  const to = endpointParts(toRef, line, 'to');
  if (from.id) edge.fromId = from.id;
  else edge.from = from.point;
  if (to.id) edge.toId = to.id;
  else edge.to = to.point;
  if (role) edge.role = role;
  if (label) edge.label = label;
  applyObjectOptions(edge, [...defaults, ...parseOptions(optionFields, `.wf line ${line}`)], false, line);
  return edge;
}

function parseNote(parts: string[], line: number): Record<string, unknown> {
  if (parts.length < 7) throw new Error(`.wf line ${line}: intent note record is incomplete`);
  const [, id, statusText, createdRevText, targetIdsText, anchorText2, body, ...optionFields] = parts;
  if (!id) throw new Error(`.wf line ${line}: intent note id is empty`);
  const status = statusText || 'open';
  if (!NOTE_STATUSES.has(status)) throw new Error(`.wf line ${line}: invalid intent note status ${statusText}`);
  const createdRev = createdRevText ? finiteNumber(createdRevText, `.wf line ${line} createdRev`) : 0;
  const note: Record<string, unknown> = {
    id,
    body,
    createdRev,
    targetIds: targetIdsText ? targetIdsText.split(',').map((targetId) => decodeTargetId(targetId, line)) : []
  };
  if (status !== 'open') note.status = status;
  if (anchorText2) note.anchor = parseAnchorPoint(anchorText2, line);
  const resolution: Record<string, unknown> = {};
  for (const [key, value] of parseOptions(optionFields, `.wf line ${line}`)) {
    if (key === 'resolvedRev') {
      resolution.rev = finiteNumber(value, `.wf line ${line} resolvedRev`);
    } else if (key === 'version') {
      resolution.versionId = value;
    } else if (key === 'outcome') {
      resolution.summary = value;
    } else if (key === 'confidence') {
      resolution.confidence = finiteNumber(value, `.wf line ${line} confidence`);
    } else {
      throw new Error(`.wf line ${line}: unknown option ${key}`);
    }
  }
  if (Object.keys(resolution).length > 0) note.resolution = resolution;
  return note;
}

// Inside c-record target lists, percent-encoding keeps commas and literal percent signs unambiguous.
function encodeTargetId(id: string): string {
  return encodeURIComponent(id);
}

function decodeTargetId(value: string, line: number): string {
  if (!value) throw new Error(`.wf line ${line}: intent note target id is empty`);
  if (/%(?![0-9A-Fa-f]{2})/.test(value)) throw new Error(`.wf line ${line}: malformed percent-encoded intent note target id`);
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(`.wf line ${line}: malformed percent-encoded intent note target id`);
  }
}

function applyObjectOptions(target: CompactNode | CompactEdge, entries: OptionEntries, isNode: boolean, line: number): void {
  for (const [key, value] of entries) {
    if (key === 'source') {
      if (!SOURCES.has(value as Source)) throw new Error(`.wf line ${line}: invalid source ${value}`);
      target.source = value;
    } else if (key === 'status') {
      if (!STATUSES.has(value as Status)) throw new Error(`.wf line ${line}: invalid status ${value}`);
      target.status = value;
    } else if (key === 'confidence') {
      target.confidence = finiteNumber(value, `.wf line ${line} confidence`);
    } else if (key === 'intent') {
      if (!INTENTS.has(value as Intent)) throw new Error(`.wf line ${line}: invalid intent ${value}`);
      target.intent = value;
    } else if (key === 'strokeWidth') {
      const width = finiteNumber(value, `.wf line ${line} strokeWidth`);
      if (isNode) objectStyle(target).strokeWidth = width;
      else target.strokeWidth = width;
    } else if (!isNode && (key === 'fromAnchor' || key === 'toAnchor')) {
      target[key] = parseAnchorPoint(value, line);
    } else if (isNode && key === 'stroke') {
      objectStyle(target).stroke = value;
    } else if (isNode && key === 'fill') {
      objectStyle(target).fill = value;
    } else if (isNode && key === 'cornerRadius') {
      objectStyle(target).cornerRadius = finiteNumber(value, `.wf line ${line} cornerRadius`);
    } else if (isNode && key === 'cornerSmoothing') {
      objectStyle(target).cornerSmoothing = finiteNumber(value, `.wf line ${line} cornerSmoothing`);
    } else if (isNode && key === 'snapped') {
      objectLayout(target).snapped = value === 'true' || value === '1';
    } else if (isNode && key === 'snapTarget') {
      objectLayout(target).snapTarget = value;
    } else if (isNode && key === 'sizeQuantum') {
      objectLayout(target).sizeQuantum = finiteNumber(value, `.wf line ${line} sizeQuantum`);
    } else if (isNode && key === 'constraint') {
      const layout = objectLayout(target);
      layout.constraints = Array.isArray(layout.constraints) ? [...layout.constraints, value] : [value];
    } else if (isNode && key === 'state') {
      target.state = value;
    } else if (isNode && key === 'points') {
      target.points = parsePoints(value, line);
    } else {
      throw new Error(`.wf line ${line}: unknown option ${key}`);
    }
  }
}

function objectStyle(target: CompactNode | CompactEdge): Record<string, unknown> {
  target.style = typeof target.style === 'object' && target.style !== null ? target.style : {};
  return target.style as Record<string, unknown>;
}

function objectLayout(target: CompactNode | CompactEdge): Record<string, unknown> {
  target.layout = typeof target.layout === 'object' && target.layout !== null ? target.layout : {};
  return target.layout as Record<string, unknown>;
}

function parseAnchorPoint(value: string, line: number): Point {
  const [x, y, extra] = value.split(',');
  if (extra !== undefined || x === undefined || y === undefined) throw new Error(`.wf line ${line}: invalid endpoint anchor`);
  return { x: finiteNumber(x, `.wf line ${line} anchor x`), y: finiteNumber(y, `.wf line ${line} anchor y`) };
}

function parsePoints(value: string, line: number): Array<{ x: number; y: number }> {
  const points = value.split(';').filter(Boolean).map((entry) => {
    const [x, y, extra] = entry.split(',');
    if (extra !== undefined || x === undefined || y === undefined) throw new Error(`.wf line ${line}: invalid points option`);
    return { x: finiteNumber(x, `.wf line ${line} point x`), y: finiteNumber(y, `.wf line ${line} point y`) };
  });
  if (points.length === 0) throw new Error(`.wf line ${line}: invalid points option`);
  return points;
}

function endpointParts(reference: string, line: number, end: 'from' | 'to'): { id?: string; point?: { x: number; y: number } } {
  if (!reference) throw new Error(`.wf line ${line}: edge ${end} endpoint is empty`);
  if (!reference.startsWith('@')) return { id: reference };
  const [x, y, extra] = reference.slice(1).split(',');
  if (extra !== undefined || x === undefined || y === undefined) throw new Error(`.wf line ${line}: invalid edge ${end} endpoint`);
  return { point: { x: finiteNumber(x, `.wf line ${line} ${end} x`), y: finiteNumber(y, `.wf line ${line} ${end} y`) } };
}

function sharedObjectDefaults(artifact: Artifact): Partial<Record<'source' | 'status' | 'confidence' | 'intent', string | number>> {
  const objects: Array<SceneNode | SceneEdge> = [...artifact.nodes, ...artifact.edges];
  const defaults: Partial<Record<'source' | 'status' | 'confidence' | 'intent', string | number>> = {};
  if (objects.length === 0) return defaults;
  const entries: Array<['source' | 'status' | 'confidence' | 'intent', string | number]> = [
    ['source', 'user'],
    ['status', 'draft'],
    ['confidence', 1],
    ['intent', 'artifact']
  ];
  for (const [key, builtin] of entries) {
    const first = objects[0][key];
    if (first !== builtin && objects.every((object) => object[key] === first)) defaults[key] = first;
  }
  return defaults;
}

function nodeOptions(node: SceneNode, defaults: Partial<Record<'source' | 'status' | 'confidence' | 'intent', string | number>>): string[] {
  const options = commonOptions(node, defaults);
  if (node.style.stroke !== 'ink') options.push(option('stroke', node.style.stroke));
  if (node.style.fill !== 'paper') options.push(option('fill', node.style.fill));
  if (node.style.strokeWidth !== 2) options.push(option('strokeWidth', formatNumber(node.style.strokeWidth)));
  if (node.style.cornerRadius !== undefined) options.push(option('cornerRadius', formatNumber(node.style.cornerRadius)));
  if (node.style.cornerSmoothing !== undefined) options.push(option('cornerSmoothing', formatNumber(node.style.cornerSmoothing)));
  if (node.state) options.push(option('state', node.state));
  if (node.layout.snapped) options.push(option('snapped', 'true'));
  if (node.layout.snapTarget) options.push(option('snapTarget', node.layout.snapTarget));
  if (node.layout.sizeQuantum !== undefined) options.push(option('sizeQuantum', formatNumber(node.layout.sizeQuantum)));
  for (const constraint of node.layout.constraints) options.push(option('constraint', constraint));
  if (node.points?.length) options.push(option('points', node.points.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(';')));
  return options;
}

function edgeOptions(edge: SceneEdge, defaults: Partial<Record<'source' | 'status' | 'confidence' | 'intent', string | number>>): string[] {
  const options = commonOptions(edge, defaults);
  if (edge.fromId && edge.fromAnchor) options.push(option('fromAnchor', anchorText(edge.fromAnchor)));
  if (edge.toId && edge.toAnchor) options.push(option('toAnchor', anchorText(edge.toAnchor)));
  if (edge.strokeWidth !== undefined && edge.strokeWidth !== 2) options.push(option('strokeWidth', formatNumber(edge.strokeWidth)));
  return options;
}

function anchorText(anchor: Point): string {
  return `${formatNumber(anchor.x)},${formatNumber(anchor.y)}`;
}

function commonOptions(object: SceneNode | SceneEdge, defaults: Partial<Record<'source' | 'status' | 'confidence' | 'intent', string | number>>): string[] {
  const options: string[] = [];
  const entries: Array<['source' | 'status' | 'confidence' | 'intent', string | number, string | number]> = [
    ['source', object.source, 'user'],
    ['status', object.status, 'draft'],
    ['confidence', object.confidence, 1],
    ['intent', object.intent, 'artifact']
  ];
  for (const [key, value, builtin] of entries) {
    if (value === defaults[key]) continue;
    if (value !== builtin) options.push(option(key, primitiveText(value)));
  }
  return options;
}

function endpointRef(id: string | null, point: { x: number; y: number }): string {
  return id ?? `@${formatNumber(point.x)},${formatNumber(point.y)}`;
}

function option(key: string, value: string): string {
  return `${key}=${value}`;
}

function primitiveText(value: string | number | boolean): string {
  return typeof value === 'number' ? formatNumber(value) : String(value);
}

function validateWfArtifact(artifact: Artifact): void {
  const objectIds = new Set<string>();
  for (const node of artifact.nodes) {
    if (objectIds.has(node.id)) throw new Error(`.wf artifact has duplicate object id ${node.id}`);
    objectIds.add(node.id);
  }
  for (const edge of artifact.edges) {
    if (objectIds.has(edge.id)) throw new Error(`.wf artifact has duplicate object id ${edge.id}`);
    objectIds.add(edge.id);
  }
  for (const note of artifact.intentNotes ?? []) {
    if (objectIds.has(note.id)) throw new Error(`.wf artifact has duplicate intent note id ${note.id}`);
    objectIds.add(note.id);
  }
  const nodeIds = new Set(artifact.nodes.map((node) => node.id));
  const endpointTargetIds = new Set([...artifact.nodes.map((node) => node.id), ...artifact.edges.map((edge) => edge.id)]);
  for (const node of artifact.nodes) {
    if (node.parentId && !nodeIds.has(node.parentId)) throw new Error(`.wf artifact has dangling parent ${node.parentId} on node ${node.id}`);
  }
  for (const edge of artifact.edges) {
    if ((edge.fromId && !endpointTargetIds.has(edge.fromId)) || (edge.toId && !endpointTargetIds.has(edge.toId))) {
      throw new Error(`.wf artifact has dangling endpoint on edge ${edge.id}`);
    }
  }
  if (hasEdgeEndpointCycle(artifact)) throw new Error('.wf artifact has cyclic edge endpoint references');
}

function parseOptions(fields: string[], context: string): OptionEntries {
  const entries: OptionEntries = [];
  for (const field of fields) {
    if (!field) continue;
    const equals = field.indexOf('=');
    if (equals <= 0) throw new Error(`${context}: invalid option ${field}`);
    entries.push([field.slice(0, equals), field.slice(equals + 1)]);
  }
  return entries;
}

function splitEscaped(line: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '\\' && index + 1 < line.length) {
      current += character + line[index + 1];
      index += 1;
    } else if (character === '|') {
      parts.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  parts.push(current);
  return parts;
}

function escapeField(value: unknown): string {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function unescapeField(value: string): string {
  let output = '';
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character !== '\\' || index + 1 >= value.length) {
      output += character;
      continue;
    }
    const escaped = value[index + 1];
    if (escaped === 'n') output += '\n';
    else if (escaped === 'r') output += '\r';
    else output += escaped;
    index += 1;
  }
  return output;
}

function finiteNumber(value: string, context: string): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${context} must be a finite number`);
  return number;
}

function numericText(value: string): boolean {
  return /^-?(?:\d+|\d*\.\d+)$/.test(value);
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('.wf numbers must be finite');
  return String(value).replace(/^(-?)0\./, '$1.');
}
