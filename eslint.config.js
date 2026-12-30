// SPDX-License-Identifier: GPL-2.0-or-later

import {defineConfig} from 'eslint/config';
import gnome from 'eslint-config-gnome';

export default defineConfig([
    gnome.configs.recommended,
    gnome.configs.jsdoc,
    {
        languageOptions: {
            globals: {global: 'readonly'},
        },
        rules: {
            'jsdoc/require-param-description': 'off',
        },
    },
    {
        // The test driver does one thing after another on purpose.
        files: ['tools/**'],
        rules: {
            'jsdoc/require-jsdoc': 'off',
            'no-await-in-loop': 'off',
        },
    },
]);
