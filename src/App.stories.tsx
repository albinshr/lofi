import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import App from './App';

const meta = {
  component: App,
  tags: ['ai-generated']
} satisfies Meta<typeof App>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EmptyCanvas: Story = {
  play: async ({ canvas }) => {
    const drawTool = canvas.getByRole('button', { name: /draw \(d\)/i });
    await expect(drawTool).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByText(/ask your agent for a wireframe/i)).toBeVisible();
    await expect(canvas.getByText(/host agent conversation/i)).toBeVisible();
  }
};

export const InsertMobileScreen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /add mobile screen/i }));
    await expect(await canvas.findByLabelText(/close mobile 1/i)).toBeVisible();
  }
};
