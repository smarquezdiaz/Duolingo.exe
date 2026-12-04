#!/usr/bin/env node
// Shared helper for the agent hooks. Read-only: never writes to the saved file.
// Usage: node emit-prompt.js <hook-name> <prompt-text>
// Reads the hook event JSON from stdin, prints the prompt plus up to 20
// triggering paths and the count of the remainder (Req 15.3, 15.4).
const MAX_PATHS = 20;
const [hookName = 'unknown-hook', ...promptParts] = process.argv.slice(2);
const prompt = promptParts.join(' ');

function collectPaths(value, out) {
  if (typeof value === 'string') return;
  if (Array.isArray(value)) {
    value.forEach((v) => (typeof v === 'string' ? out.push(v) : collectPaths(v, out)));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (/^(file_?paths?|files|paths?|file_?name)$/i.test(k)) {
        if (typeof v === 'string') out.push(v);
        else collectPaths(v, out);
      } else if (typeof v === 'object') {
        collectPaths(v, out);
      }
    }
  }
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  try {
    const paths = [];
    try {
      collectPaths(JSON.parse(raw || '{}'), paths);
    } catch (_) {
      /* non-JSON stdin: no paths */
    }
    const unique = [...new Set(paths)];
    if (unique.length === 0) throw new Error('no triggering file path found in hook input');
    const shown = unique.slice(0, MAX_PATHS);
    const rest = unique.length - shown.length;
    const lines = [prompt, '', 'Triggering files:', ...shown.map((p) => `- ${p}`)];
    if (rest > 0) lines.push(`... and ${rest} additional file(s) not listed.`);
    lines.push('', 'Do not modify the saved file as part of this hook; only report or write related tests/notes.');
    process.stdout.write(lines.join('\n') + '\n');
  } catch (err) {
    process.stderr.write(`Hook "${hookName}" failed to send its prompt: ${err.message}. Saved file left unchanged.\n`);
    process.exit(1);
  }
});
