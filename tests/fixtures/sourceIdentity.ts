import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Include new feature files as well as tracked source; an unstaged diff alone omits them. */
export function applicationIdentity() {
  const paths = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      'apps/desktop/src',
      'apps/desktop/src-tauri/src',
      'packages/contracts',
    ],
    { encoding: 'utf8' },
  )
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .sort();
  const sourceFiles = [...new Set(paths)].map((path) => ({
    path,
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
  }));
  return {
    sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim(),
    applicationSourceSha256: createHash('sha256')
      .update(JSON.stringify(sourceFiles))
      .digest('hex'),
    sourceFiles,
  };
}
