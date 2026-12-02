import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { SceneSvg } from './SceneSvg';
import { createArtifact, makeEdge, makeNode } from './scene';
import type { Artifact } from './types';

function primitiveArtifact(): Artifact {
  const artifact = createArtifact('design', 'Primitive inventory', false);
  artifact.nodes = [
    makeNode('box', 'box', { x: 0, y: 0, width: 180, height: 110 }, { role: 'service', label: 'Billing API' }),
    makeNode('ellipse', 'ellipse', { x: 250, y: 0, width: 120, height: 120 }, { role: 'database', label: 'DB' }),
    makeNode('image', 'image', { x: 430, y: 0, width: 150, height: 110 }, { role: 'image', label: 'Screenshot' }),
    makeNode('annotation', 'path', { x: 30, y: 180, width: 180, height: 110 }, {
      role: 'annotation',
      label: 'review this',
      confidence: 0.5,
      points: [
        { x: 35, y: 260 },
        { x: 105, y: 185 },
        { x: 205, y: 270 }
      ],
      rawStroke: [
        { x: 35, y: 260, t: 1 },
        { x: 105, y: 185, t: 2 },
        { x: 205, y: 270, t: 3 }
      ]
    })
  ];
  artifact.edges = [
    makeEdge('flow', 'arrow', { x: 180, y: 58 }, { x: 250, y: 58 }, { role: 'depends-on', fromId: 'box', toId: 'ellipse' })
  ];
  return artifact;
}

function mobileScreenArtifact(): Artifact {
  const artifact = createArtifact('mobile', 'Mobile screen', false);
  artifact.nodes = [
    makeNode('screen', 'group', { x: 0, y: 0, width: 390, height: 844 }, { role: 'screen.mobile', label: 'Mobile 1' }),
    makeNode('headline', 'text', { x: 48, y: 96, width: 240, height: 48 }, { role: 'doc.heading', label: "Today's habits", parentId: 'screen' }),
    makeNode('action', 'box', { x: 48, y: 180, width: 294, height: 64 }, { role: 'button', label: 'Add habit', parentId: 'screen' })
  ];
  return artifact;
}

const meta = {
  component: SceneSvg,
  tags: ['ai-generated'],
  args: {
    camera: { x: 250, y: 160, zoom: 0.8 },
    viewport: { width: 900, height: 600 },
    selectedIds: []
  }
} satisfies Meta<typeof SceneSvg>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PrimitiveInventory: Story = {
  args: { artifact: primitiveArtifact() },
  play: async ({ canvas }) => {
    const scene = canvas.getByLabelText('Primitive inventory scene');
    await expect(scene).toHaveAttribute('data-visible-nodes', '4');
    await expect(scene).toHaveAttribute('data-visible-edges', '1');
    await expect(canvas.getByText('Billing API')).toBeVisible();
  }
};

export const SelectedNode: Story = {
  args: {
    artifact: primitiveArtifact(),
    selectedIds: ['box']
  }
};

export const MobileScreenWithClose: Story = {
  args: {
    artifact: mobileScreenArtifact(),
    camera: { x: 195, y: 250, zoom: 0.75 },
    viewport: { width: 800, height: 700 },
    onScreenClose: () => undefined
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Close Mobile 1')).toBeVisible();
  }
};

export const ActiveStrokeAndMarquee: Story = {
  args: {
    artifact: primitiveArtifact(),
    activeStroke: [
      { x: 250, y: 210 },
      { x: 310, y: 230 },
      { x: 380, y: 220 }
    ],
    marquee: { x: 230, y: 180, width: 210, height: 130 }
  }
};

export const CssCheck: Story = {
  args: { artifact: primitiveArtifact() },
  play: async ({ canvas }) => {
    const scene = canvas.getByLabelText('Primitive inventory scene');
    // .scene-svg is positioned by src/styles.scss; static positioning means the app stylesheet did not load.
    await expect(getComputedStyle(scene).position).toBe('absolute');
  }
};
