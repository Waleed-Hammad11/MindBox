const expoConfig = require('eslint-config-expo/flat');

module.exports = [
  ...expoConfig,
  {
    ignores: [
      'android/**',
      'ios/**',
      'dist/**',
      '.expo/**',
      'coverage/**',
      '_verify_*/**',
    ],
  },
  {
    files: ['plugins/**/*.js', '*.config.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
];
