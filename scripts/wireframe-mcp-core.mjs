import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod/v4';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const MUTATION = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

function result(value) {
  return {
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    ...(value && typeof value === 'object' && value.ok === false ? { isError: true } : {})
  };
}

async function invokeJson(invokeCanvas, method, args = []) {
  const compactArgs = [...args];
  while (compactArgs.length > 0 && compactArgs[compactArgs.length - 1] === undefined) compactArgs.pop();
  return result(await invokeCanvas(method, compactArgs));
}

const SERVER_INSTRUCTIONS = `wireframe is a semantic correction canvas. Treat the canvas artifact as source of truth and keep the user in control.

Core safety rules:
- Never claim a scene mutation is applied merely because a tool staged it. Staging opens a canvas preview; only the user can apply or cancel it in the canvas.
- There are intentionally no apply or approve tools. Preview application and artifact approval are canvas-only user actions; do not try to bypass that boundary.
- Always stage patches with the current baseRev from the smallest useful read. If staging fails as stale, reread and rebase.
- Prefer get_artifact_summary, get_scene_diff, get_viewport, get_selection, or get_packet over get_scene for routine synchronization.
- When consuming get_scene_diff, treat replaceIntentNotes as the complete current note list (possibly empty) and nextNote as the safe allocation counter; never merge replacement notes with local notes or combine them with legacy upsert/delete note channels.
- Preserve user labels, naming, formatting, low-fi grayscale tokens, and explicit uncertainty.
- When intent notes are present, read get_pending_intent_notes or the intent-notes resources. Treat targetIds as authoritative, include sourceNoteId provenance in patch operations when possible, and never mark notes resolved yourself.

Creation fast paths:
- For website input, fetch HTML outside the browser and pass it to import_website in one call. The canvas never fetches remote sites itself.
- For screenshots or sketch images, act as the vision layer: reconstruct a compact semantic scene directly and call import_scene. Include device/screen group nodes when visible.
- For direct whole-scene edits, read get_scene_wf, edit only needed lines while preserving ids and rev, then call replace_wf.
- For targeted semantic changes, prefer stage_scene_patch over refine.

Approval and implementation:
- Use previous_version, next_version, compare, and revert only as host-mediated review actions. revert requires visible compare mode.
- implementation_handoff is read-only and fails while the working copy diverges from the approved immutable version. Ask the user to approve in the canvas; never claim approval yourself.
`;

export function createWireframeMcpServer(invokeCanvas) {
  const server = new McpServer({
    name: 'wireframe-agent-space',
    version: '0.1.0'
  }, {
    instructions: SERVER_INSTRUCTIONS
  });

  const tool = (name, description, inputSchema, annotations, run) => {
    server.registerTool(name, {
      description,
      ...(inputSchema ? { inputSchema } : {}),
      annotations
    }, run);
  };

  const noArgs = (name, description, method) => {
    tool(name, description, null, READ_ONLY, async () => invokeJson(invokeCanvas, method));
  };

  tool('list_artifacts', 'List artifacts visible to the connected wireframe canvas, with revision, version, preview, and viewport metadata.', null, READ_ONLY, async () => {
    const summary = await invokeCanvas('summary');
    return result({
      format: 'wireframe-artifact-list/v1',
      activeArtifactId: summary.artifact.id,
      artifacts: [summary.artifact],
      versions: summary.versions,
      preview: summary.preview,
      viewport: summary.viewport,
      intentNotes: summary.intentNotes,
      status: summary.status
    });
  });
  noArgs('get_artifact_summary', 'Read compact artifact metadata, revision, versions, active preview, compare state, viewport, and bridge status.', 'summary');
  noArgs('get_scene', 'Read the compact full scene. Prefer get_artifact_summary, get_viewport, or get_scene_diff for routine synchronization.', 'scene');
  noArgs('get_scene_wf', 'Read the full scene in token-efficient line-oriented .wf format for direct whole-scene editing.', 'sceneWf');
  noArgs('get_selection', 'Read the IDs currently selected on the canvas.', 'selection');
  noArgs('get_viewport', 'Read the camera, screen size, and world-space viewport rectangle.', 'viewport');
  noArgs('get_intent_notes', 'Read all structured object-anchored intent notes with status, targets, creation revisions, and resolution provenance.', 'intentNotes');
  noArgs('get_pending_intent_notes', 'Read queued, interpreting, preview-ready, or stale intent notes awaiting agent/user resolution. Treat targetIds as authoritative and preserve sourceNoteId provenance.', 'pendingIntentNotes');

  tool('get_scene_diff', 'Read visual changes since a known immutable scene revision plus authoritative replaceIntentNotes/nextNote coordination state, including same-revision note-only updates. Falls back with an error when that revision is unavailable.', {
    sinceRev: z.number().int().nonnegative().describe('Known artifact revision to diff against')
  }, READ_ONLY, async ({ sinceRev }) => invokeJson(invokeCanvas, 'sceneDiff', [sinceRev]));

  tool('get_packet', 'Build the standard wireframe-agent-packet/v1 payload with the smallest useful projection.', {
    intent: z.enum(['interpret', 'refine', 'implement', 'review']).optional(),
    projection: z.enum(['summary', 'diff', 'selection', 'viewport', 'full']).optional(),
    options: z.record(z.string(), z.unknown()).optional()
  }, READ_ONLY, async ({ intent, projection, options }) => invokeJson(invokeCanvas, 'packet', [intent ?? 'interpret', projection ?? 'summary', options ?? {}]));

  tool('generate', 'Generate the first editable wireframe or AI R&D system diagram from a prompt. On a nonempty board this stages a replacement preview instead of overwriting.', {
    prompt: z.string().min(1)
  }, MUTATION, async ({ prompt }) => invokeJson(invokeCanvas, 'generate', [prompt]));

  tool('import_website', 'Convert host-fetched website HTML into an editable semantic desktop wireframe. The canvas never makes network requests; fetch HTML outside the browser first.', {
    url: z.string().min(1),
    html: z.string().min(1)
  }, MUTATION, async ({ url, html }) => invokeJson(invokeCanvas, 'importWebsite', [url, html]));

  tool('import_scene', 'Import a tolerant compact scene reconstructed by the agent from an image, screenshot, sketch, or description.', {
    scene: z.looseObject({
      nodes: z.array(z.record(z.string(), z.unknown())).min(1),
      edges: z.array(z.record(z.string(), z.unknown())).optional()
    })
  }, MUTATION, async ({ scene }) => invokeJson(invokeCanvas, 'importScene', [scene]));

  tool('import_wf', 'Import a separate line-oriented .wf scene. On a nonempty board this stages a replacement preview.', {
    text: z.string().min(1)
  }, MUTATION, async ({ text }) => invokeJson(invokeCanvas, 'importWf', [text]));

  tool('replace_wf', 'Stage an edited .wf round-trip as a whole-scene replacement patch. The embedded rev must match the current base revision.', {
    text: z.string().min(1)
  }, MUTATION, async ({ text }) => invokeJson(invokeCanvas, 'replaceWf', [text]));

  tool('refine', 'Build a deterministic interpretation preview from conversation feedback. The user must apply the preview in the canvas.', {
    feedback: z.string().min(1)
  }, MUTATION, async ({ feedback }) => invokeJson(invokeCanvas, 'refine', [feedback]));

  tool('stage_scene_patch', 'Stage an agent-authored semantic scene patch with baseRev. This never mutates the working scene; it opens a visible canvas preview for user confirmation.', {
    patch: z.looseObject({
      baseRev: z.number().int().nonnegative(),
      ops: z.array(z.looseObject({ op: z.string().min(1) }))
    }),
    explanation: z.record(z.string(), z.unknown()).optional()
  }, MUTATION, async ({ patch, explanation }) => invokeJson(invokeCanvas, 'stagePatch', [patch, explanation]));

  tool('discard_staged_patch', 'Discard the active staged preview without changing the scene revision.', null, MUTATION, async () => invokeJson(invokeCanvas, 'cancelPreview'));
  tool('previous_version', 'Navigate to the previous immutable artifact version.', null, MUTATION, async () => invokeJson(invokeCanvas, 'previousVersion'));
  tool('next_version', 'Navigate to the next immutable artifact version.', null, MUTATION, async () => invokeJson(invokeCanvas, 'nextVersion'));
  tool('compare', 'Cycle the host-mediated compare view.', null, MUTATION, async () => invokeJson(invokeCanvas, 'compare'));
  tool('revert', 'Restore the compare base as the working copy without deleting newer immutable versions.', null, DESTRUCTIVE, async () => invokeJson(invokeCanvas, 'revert'));
  tool('implementation_handoff', 'Read the approved no-reprompt implementation handoff brief. Fails while the working copy has unapproved changes.', null, READ_ONLY, async () => invokeJson(invokeCanvas, 'implementationHandoff'));

  const jsonResource = (name, uri, description, method, args = []) => {
    server.registerResource(name, uri, { description, mimeType: 'application/json' }, async () => ({
      contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(await invokeCanvas(method, args)) }]
    }));
  };

  server.registerResource('artifacts', 'wireframe://artifacts', { description: 'wireframe artifact list', mimeType: 'application/json' }, async () => {
    const summary = await invokeCanvas('summary');
    return {
      contents: [{
        uri: 'wireframe://artifacts',
        mimeType: 'application/json',
        text: JSON.stringify({ format: 'wireframe-artifact-list/v1', activeArtifactId: summary.artifact.id, artifacts: [summary.artifact] })
      }]
    };
  });
  jsonResource('artifact-summary', 'wireframe://artifact/current/summary', 'Compact artifact summary and host state', 'summary');
  jsonResource('artifact-scene', 'wireframe://artifact/current/scene', 'Compact full scene', 'scene');
  jsonResource('artifact-viewport', 'wireframe://artifact/current/viewport', 'Live viewport state', 'viewport');
  jsonResource('artifact-selection', 'wireframe://artifact/current/selection', 'Current selection IDs', 'selection');
  jsonResource('artifact-intent-notes', 'wireframe://artifact/current/intent-notes', 'All structured intent notes', 'intentNotes');
  jsonResource('artifact-pending-intent-notes', 'wireframe://artifact/current/pending-intent-notes', 'Pending structured intent notes', 'pendingIntentNotes');
  server.registerResource('artifact-scene-wf', 'wireframe://artifact/current/scene.wf', { description: 'Line-oriented .wf scene', mimeType: 'text/plain' }, async () => ({
    contents: [{ uri: 'wireframe://artifact/current/scene.wf', mimeType: 'text/plain', text: await invokeCanvas('sceneWf') }]
  }));

  return server;
}
