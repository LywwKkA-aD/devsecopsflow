import { defineConfig } from 'vite'
import { editorPlugin } from './server/editorPlugin.ts'

export default defineConfig(({ mode }) => ({
  // The scene editor's endpoints exist only in the dev server (the plugin applies to `serve`).
  plugins: [editorPlugin({ fixtures: process.env.VITE_TEST_SCENES === '1' })],
  define: {
    SHOW_PRIVATE: JSON.stringify(mode === 'development' || process.env.VITE_PRIVATE_SCENES === '1'),
    SHOW_FIXTURES: JSON.stringify(process.env.VITE_TEST_SCENES === '1'),
  },
}))
