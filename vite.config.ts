import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (Object.entries(env).some(([name, value]) => /SERVICE|SECRET|PASSWORD|PRIVATE_KEY/i.test(name) || value.startsWith('sb_secret_') ||
    (value.startsWith('eyJ') && Buffer.from(value.split('.')[1] || '', 'base64url').toString().includes('service_role')))) {
    throw Error('Remove privileged credentials from VITE_ variables.');
  }
  if (command === 'build' && (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY)) throw Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before building.');
  return {
  plugins: [
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
  };
})
