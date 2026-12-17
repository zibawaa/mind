#!/usr/bin/env node
/**
 * Idempotent installer for the Mind Agent Skill.
 * Writes atomically via temp-file rename so retries converge cleanly.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..').replace(/\\/g, '/');
const sourceSkill = path.join(__dirname, 'SKILL.md');
const targetDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(os.homedir(), '.agents', 'skills', 'mind-board');
const targetFile = path.join(targetDir, 'SKILL.md');

await fs.mkdir(targetDir, { recursive: true });
const rawContent = await fs.readFile(sourceSkill, 'utf8');
const content = rawContent.replaceAll('<MIND_REPO_PATH>', repoRoot);
const tmpFile = `${targetFile}.${process.pid}.tmp`;
await fs.writeFile(tmpFile, content, 'utf8');
await fs.rename(tmpFile, targetFile);

console.log(`Installed mind-board skill atomically to: ${targetFile}`);
console.log(`Configured Mind repo path: ${repoRoot}`);
