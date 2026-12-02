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
    await expect(canvas.getByText(/sketch the idea/i)).toBeVisible();
    await expect(canvas.getByText(/no design-tool knowledge required/i)).toBeVisible();
    await expect(canvas.getByText(/describe the project to your agent/i)).toBeVisible();
    await expect(canvas.getByText(/review each agent preview, then approve the version/i)).toBeVisible();
    await expect(canvas.getByRole('button', { name: /start mobile screen/i })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /draw with shape/i })).toBeVisible();
  }
};

export const InsertMobileScreen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /add mobile screen/i }));
    await expect(await canvas.findByLabelText(/close mobile 1/i)).toBeVisible();
  }
};
