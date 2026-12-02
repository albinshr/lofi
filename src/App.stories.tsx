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
    const shapeTool = canvas.getByRole('button', { name: /shape \(d\)/i });
    await expect(shapeTool).toHaveAttribute('aria-pressed', 'true');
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
