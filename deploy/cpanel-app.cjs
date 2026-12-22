'use strict';

const { readFileSync, realpathSync } = require('node:fs');
const { join } = require('node:path');

const release = realpathSync(join(__dirname, 'current'));
const revision = readFileSync(join(release, '.release'), 'utf8').trim();
if (!/^[0-9a-f]{40}$/.test(revision)) {
  throw new Error('Identificador de versión inválido.');
}

process.env.NODE_ENV = 'production';
process.env.PLP_RELEASE = revision;
process.env.PLP_UPLOAD_ROOT ??= join(__dirname, 'shared', 'uploads');
require(join(release, 'dist', 'main.js'));
