import { center } from './geometry';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from './scene';
import type { Artifact, SceneNode } from './types';

export const AI_NODE_ROLES = [
  'ai.objective',
  'ai.hypothesis',
  'ai.dataset',
  'ai.data-pipeline',
  'ai.experiment',
  'ai.training-run',
  'ai.model',
  'ai.checkpoint',
  'ai.evaluation',
  'ai.metric',
  'ai.agent',
  'ai.researcher',
  'ai.feedback',
  'ai.compute',
  'ai.storage',
  'ai.output'
] as const;

export const AI_EDGE_ROLES = [
  'ai.consumes',
  'ai.produces',
  'ai.trains',
  'ai.evaluates',
  'ai.selects',
  'ai.triggers',
  'ai.depends-on',
  'ai.feeds-back'
] as const;

export type AiNodeRole = (typeof AI_NODE_ROLES)[number];
export type AiEdgeRole = (typeof AI_EDGE_ROLES)[number];

const ROLE_ALIASES: Array<[string, AiNodeRole]> = [
  ['research objective', 'ai.objective'],
  ['objective', 'ai.objective'],
  ['goal', 'ai.objective'],
  ['hypothesis', 'ai.hypothesis'],
  ['data pipeline', 'ai.data-pipeline'],
  ['pipeline', 'ai.data-pipeline'],
  ['dataset', 'ai.dataset'],
  ['data set', 'ai.dataset'],
  ['corpus', 'ai.dataset'],
  ['training run', 'ai.training-run'],
  ['training', 'ai.training-run'],
  ['fine tune', 'ai.training-run'],
  ['finetune', 'ai.training-run'],
  ['experiment', 'ai.experiment'],
  ['checkpoint', 'ai.checkpoint'],
  ['model', 'ai.model'],
  ['evaluation harness', 'ai.evaluation'],
  ['evaluation', 'ai.evaluation'],
  ['eval', 'ai.evaluation'],
  ['metric', 'ai.metric'],
  ['score', 'ai.metric'],
  ['accuracy', 'ai.metric'],
  ['loss', 'ai.metric'],
  ['agent', 'ai.agent'],
  ['controller', 'ai.agent'],
  ['researcher', 'ai.researcher'],
  ['scientist', 'ai.researcher'],
  ['human feedback', 'ai.feedback'],
  ['feedback', 'ai.feedback'],
  ['gpu cluster', 'ai.compute'],
  ['compute', 'ai.compute'],
  ['gpu', 'ai.compute'],
  ['storage', 'ai.storage'],
  ['artifact store', 'ai.storage'],
  ['output', 'ai.output'],
  ['deployment', 'ai.output'],
  ['report', 'ai.output']
];

function normalizeWords(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
}

export function aiRoleForPhrase(text: string): AiNodeRole | undefined {
  const normalized = normalizeWords(text);
  const aliases = [...ROLE_ALIASES].sort((a, b) => b[0].length - a[0].length);
  for (const [alias, role] of aliases) {
    const needle = ` ${normalizeWords(alias).trim()} `;
    if (normalized.includes(needle)) return role;
  }
  return undefined;
}

export function inferAiNodeRole(label: string): { role: AiNodeRole; confidence: number } | undefined {
  const role = aiRoleForPhrase(label);
  if (!role) return undefined;
  const confidence = role === 'ai.model' || role === 'ai.output' ? 0.74 : 0.84;
  return { role, confidence };
}

export function inferAiEdgeRole(label: string, fromRole?: string, toRole?: string): { role: AiEdgeRole; confidence: number } | undefined {
  const normalized = normalizeWords(label);
  if (/\b(feeds? back|feedback)\b/.test(normalized)) return { role: 'ai.feeds-back', confidence: 0.9 };
  if (/\b(consumes?|uses?|reads?)\b/.test(normalized)) return { role: 'ai.consumes', confidence: 0.86 };
  if (/\b(produces?|generates?|writes?)\b/.test(normalized)) return { role: 'ai.produces', confidence: 0.86 };
  if (/\b(trains?|fine tunes?|finetunes?)\b/.test(normalized)) return { role: 'ai.trains', confidence: 0.88 };
  if (/\b(evaluates?|benchmarks?|scores?)\b/.test(normalized)) return { role: 'ai.evaluates', confidence: 0.88 };
  if (/\b(selects?|chooses?|picks?)\b/.test(normalized)) return { role: 'ai.selects', confidence: 0.86 };
  if (/\b(triggers?|starts?|runs?)\b/.test(normalized)) return { role: 'ai.triggers', confidence: 0.84 };
  if (/\b(depends? on|requires?)\b/.test(normalized)) return { role: 'ai.depends-on', confidence: 0.84 };

  const dataSource = fromRole === 'ai.dataset' || fromRole === 'ai.data-pipeline';
  const dataConsumer = toRole === 'ai.data-pipeline' || toRole === 'ai.experiment' || toRole === 'ai.training-run';
  if (dataSource && dataConsumer) return { role: 'ai.consumes', confidence: 0.78 };

  const trainingLike = fromRole === 'ai.experiment' || fromRole === 'ai.training-run';
  if (trainingLike && toRole === 'ai.model') return { role: 'ai.trains', confidence: 0.78 };
  if (trainingLike && toRole === 'ai.checkpoint') return { role: 'ai.produces', confidence: 0.78 };

  const modelLike = fromRole === 'ai.model' || fromRole === 'ai.checkpoint' || fromRole === 'ai.experiment' || fromRole === 'ai.training-run';
  if (modelLike && (toRole === 'ai.evaluation' || toRole === 'ai.metric')) return { role: 'ai.evaluates', confidence: 0.74 };

  const resultLike = fromRole === 'ai.evaluation' || fromRole === 'ai.metric';
  const feedbackTarget = toRole === 'ai.feedback' || toRole === 'ai.researcher' || toRole === 'ai.agent';
  if (resultLike && feedbackTarget) return { role: 'ai.feeds-back', confidence: 0.82 };

  const feedbackSource = fromRole === 'ai.feedback' || fromRole === 'ai.researcher' || fromRole === 'ai.agent';
  if (feedbackSource && (toRole === 'ai.experiment' || toRole === 'ai.training-run')) return { role: 'ai.triggers', confidence: 0.78 };

  if ((fromRole === 'ai.objective' || fromRole === 'ai.hypothesis') && (toRole === 'ai.experiment' || toRole === 'ai.training-run')) {
    return { role: 'ai.selects', confidence: 0.78 };
  }
  if (toRole === 'ai.compute' || toRole === 'ai.storage') return { role: 'ai.depends-on', confidence: 0.7 };
  return undefined;
}

function nodeBounds(x: number, y: number) {
  return { x, y, width: 192, height: 72 };
}

function addBlock(artifact: Artifact, role: AiNodeRole, label: string, x: number, y: number, confidence = 0.86): SceneNode {
  const node = makeNode(allocateNodeId(artifact), 'box', nodeBounds(x, y), {
    role,
    label,
    source: 'agent',
    confidence
  });
  artifact.nodes.push(node);
  return node;
}

function connect(artifact: Artifact, from: SceneNode, to: SceneNode, role: AiEdgeRole, label: string, confidence = 0.84): void {
  artifact.edges.push(makeEdge(allocateEdgeId(artifact), 'arrow', center(from.bounds), center(to.bounds), {
    role,
    label,
    fromId: from.id,
    toId: to.id,
    source: 'agent',
    confidence
  }));
}

function objectiveLabel(prompt: string): string {
  const firstLine = prompt.trim().split(/[\n.!?]/)[0]?.trim() ?? '';
  if (!firstLine) return 'Research objective';
  if (firstLine.length <= 72) return firstLine;
  const truncated = firstLine.slice(0, 69);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${truncated.slice(0, lastSpace > 40 ? lastSpace : 69).trimEnd()}...`;
}

export function generateAiRdArtifact(prompt: string): Artifact {
  const title = objectiveLabel(prompt);
  const artifact = createArtifact('design', title === 'Research objective' ? 'AI R&D system' : title, false);
  artifact.kind = 'ai-rd-system';
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.prompt = prompt.trim();

  const normalized = prompt.toLowerCase();
  const wantsTraining = /\b(train|training|fine.?tune|checkpoint|model)\b/.test(normalized);
  const wantsCheckpoint = /\bcheckpoint\b/.test(normalized);
  const wantsPipeline = /\b(pipeline|ingest|preprocess|clean|transform)\b/.test(normalized);
  const wantsMetric = /\b(metric|accuracy|loss|score|benchmark)\b/.test(normalized);
  const wantsAgent = /\b(agent|autonomous|controller)\b/.test(normalized);
  const wantsResearcher = /\b(researcher|scientist|human|manual review)\b/.test(normalized);
  const wantsCompute = /\b(compute|gpu|cluster|infrastructure)\b/.test(normalized);
  const wantsStorage = /\b(storage|artifact store|bucket|warehouse|s3)\b/.test(normalized);

  const objective = addBlock(artifact, 'ai.objective', objectiveLabel(prompt), 0, 0, 0.9);
  const dataset = addBlock(artifact, 'ai.dataset', 'Dataset', 0, 180);
  const experiment = addBlock(artifact, 'ai.experiment', 'Experiment', 280, 0);
  const pipeline = wantsPipeline ? addBlock(artifact, 'ai.data-pipeline', 'Data pipeline', 280, 180) : undefined;

  let producer = experiment;
  let evaluationX = 560;
  let training: SceneNode | undefined;
  let model: SceneNode | undefined;
  if (wantsTraining) {
    training = addBlock(artifact, 'ai.training-run', 'Training run', 560, 0);
    model = addBlock(artifact, wantsCheckpoint ? 'ai.checkpoint' : 'ai.model', wantsCheckpoint ? 'Checkpoint' : 'Model', 840, 0);
    producer = model;
    evaluationX = 1120;
  }

  const evaluation = addBlock(artifact, 'ai.evaluation', 'Evaluation', evaluationX, 0);
  const outputX = evaluationX + 280;
  const output = addBlock(artifact, 'ai.output', 'Output', outputX, 0, 0.78);
  const feedback = addBlock(artifact, 'ai.feedback', wantsResearcher ? 'Researcher feedback' : 'Feedback', Math.max(560, evaluationX - 280), 240);

  connect(artifact, objective, experiment, 'ai.selects', 'selects');
  connect(artifact, dataset, pipeline ?? experiment, 'ai.consumes', 'feeds');
  if (pipeline) connect(artifact, pipeline, training ?? experiment, 'ai.consumes', 'prepared data');
  if (training) connect(artifact, experiment, training, 'ai.triggers', 'starts');
  if (training && model) connect(artifact, training, model, model.role === 'ai.checkpoint' ? 'ai.produces' : 'ai.trains', model.role === 'ai.checkpoint' ? 'writes' : 'trains');
  connect(artifact, producer, evaluation, 'ai.evaluates', wantsCheckpoint ? 'checks' : 'evaluates');
  connect(artifact, evaluation, feedback, 'ai.feeds-back', 'results');
  connect(artifact, feedback, experiment, 'ai.triggers', 'next experiment');
  connect(artifact, evaluation, output, 'ai.produces', 'report');

  if (wantsMetric) {
    const metric = addBlock(artifact, 'ai.metric', 'Metric', evaluationX, 180);
    connect(artifact, evaluation, metric, 'ai.produces', 'scores');
    connect(artifact, metric, feedback, 'ai.feeds-back', 'feeds back');
  }
  if (wantsCompute) {
    const compute = addBlock(artifact, 'ai.compute', 'Compute', 560, 240);
    connect(artifact, training ?? experiment, compute, 'ai.depends-on', 'requires');
  }
  if (wantsStorage) {
    const storage = addBlock(artifact, 'ai.storage', 'Storage', 280, 360);
    connect(artifact, pipeline ?? dataset, storage, 'ai.produces', 'stores');
  }
  if (wantsAgent) {
    const agent = addBlock(artifact, 'ai.agent', 'Agent controller', 560, -160, 0.78);
    connect(artifact, feedback, agent, 'ai.feeds-back', 'informs');
    connect(artifact, agent, experiment, 'ai.triggers', 'proposes');
  }
  if (wantsResearcher) {
    const researcher = addBlock(artifact, 'ai.researcher', 'Researcher', 840, -160);
    connect(artifact, researcher, feedback, 'ai.feeds-back', 'reviews');
  }

  return artifact;
}
