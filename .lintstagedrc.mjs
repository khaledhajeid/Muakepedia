const config = {
  '*.{ts,tsx,js,mjs,cjs}': ['eslint --fix --max-warnings=0 --no-warn-ignored', 'prettier --write'],
  '*.{json,md,mdx,css,scss,yml,yaml}': ['prettier --write'],
}

export default config
