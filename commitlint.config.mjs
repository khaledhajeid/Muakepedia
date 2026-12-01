/** Conventional Commits — see CONTRIBUTING.md */
const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'body-max-line-length': [1, 'always', 100],
    // Arabic or mixed subjects are fine; don't force lower-case
    'subject-case': [0],
  },
}

export default config
