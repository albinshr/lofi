import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { makeNode } from './scene';
import { SelectionContextBar } from './selectionContext';
import type { SceneNode } from './types';

function recognizedBox(): SceneNode {
  return makeNode('n1', 'box', { x: 10, y: 10, width: 192, height: 72 }, {
    label: 'Billing API',
    role: 'unknown',
    confidence: 0.74,
    snapped: true,
    rawStroke: [
      { x: 10, y: 10, t: 1 },
      { x: 202, y: 14, t: 2 },
      { x: 198, y: 82, t: 3 },
      { x: 12, y: 80, t: 4 }
    ]
  });
}

function annotationNode(): SceneNode {
  return makeNode('n2', 'path', { x: 30, y: 30, width: 160, height: 96 }, {
    label: 'rethink this',
    role: 'annotation',
    confidence: 0.48,
    points: [
      { x: 34, y: 110 },
      { x: 92, y: 36 },
      { x: 184, y: 118 }
    ],
    rawStroke: [
      { x: 34, y: 110, t: 1 },
      { x: 92, y: 36, t: 2 },
      { x: 184, y: 118, t: 3 }
    ]
  });
}

const meta = {
  component: SelectionContextBar,
  tags: ['ai-generated'],
  args: {
    node: recognizedBox(),
    parentLabel: 'Mobile 1',
    onCorrectPrimitive: () => undefined,
    onCommitField: () => undefined
  }
} satisfies Meta<typeof SelectionContextBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RecognizedBox: Story = {
  play: async ({ canvas }) => {
    const currentPrimitive = canvas.getByRole('button', { name: /correct as box/i });
    const label = canvas.getByLabelText('Label') as HTMLInputElement;
    await expect(currentPrimitive).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByText('74% recognition')).toBeVisible();
    await expect(canvas.getByText('Inside Mobile 1')).toBeVisible();
    expect(label.value).toBe('Billing API');
  }
};

export const AnnotationCorrection: Story = {
  args: {
    node: annotationNode(),
    parentLabel: null
  }
};

export const TemplateLocked: Story = {
  args: {
    node: makeNode('template', 'box', { x: 0, y: 0, width: 390, height: 56 }, {
      role: 'navigation.header',
      source: 'template'
    }),
    parentLabel: null
  }
};

export const CustomSemanticRole: Story = {
  args: {
    node: makeNode('database', 'ellipse', { x: 10, y: 10, width: 120, height: 120 }, {
      label: 'Postgres',
      role: 'database',
      confidence: 1
    }),
    parentLabel: null
  }
};
