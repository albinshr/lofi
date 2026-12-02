import { definePreview } from '@storybook/react-vite';
import { createPagesState } from '../src/pages';
import { serializePagesState } from '../src/persistence';
import '../src/styles.scss';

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
    localStorage.setItem('lofi.pages.v1', serializePagesState(createPagesState()));
    localStorage.setItem('lofi.autosnap', 'on');
    localStorage.removeItem('lofi.artifact.v1');
    localStorage.removeItem('lofi.raw-strokes.v1');
    localStorage.removeItem('lofi.version-history.v1');
    localStorage.removeItem('wireframe.pages.v1');
    localStorage.removeItem('wireframe.autosnap');
    localStorage.removeItem('wireframe.artifact.v1');
    localStorage.removeItem('wireframe.raw-strokes.v1');
    localStorage.removeItem('wireframe.version-history.v1');
  },
});