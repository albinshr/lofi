import { definePreview } from '@storybook/react-vite';
import { createPagesState } from '../src/pages';
import { serializePagesState } from '../src/persistence';
import '../src/styles.css';

export default definePreview({
  addons: [],
  parameters: {
    layout: 'fullscreen',
    controls: {
      matchers: {
       color: /(background|color)$/i,
       date: /Date$/i,
      },
    },
  },
  beforeEach() {
    localStorage.setItem('wireframe.pages.v1', serializePagesState(createPagesState()));
    localStorage.setItem('wireframe.autosnap', 'on');
    localStorage.removeItem('wireframe.artifact.v1');
    localStorage.removeItem('wireframe.raw-strokes.v1');
    localStorage.removeItem('wireframe.version-history.v1');
  },
});