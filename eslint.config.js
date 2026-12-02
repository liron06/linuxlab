import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'

export default tseslint.config(
  { ignores: ['dist/**', 'dist-prefix/**', 'public/runtime/**', 'public/assets/c-sdk-*/**', 'playwright-report/**', 'test-results/**'] },
  { files: ['**/*.{js,mjs}'], ...js.configs.recommended, languageOptions: { globals: {
    console: 'readonly', process: 'readonly', fetch: 'readonly', AbortSignal: 'readonly',
  } } },
  { files: ['**/*.{ts,tsx}'], extends: [js.configs.recommended, ...tseslint.configs.recommended],
    plugins: { 'react-hooks': hooks }, rules: hooks.configs.recommended.rules },
)
