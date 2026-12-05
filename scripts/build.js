const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');

// Ensure dist directory exists
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// Recursively collect files with given extension (returned as posix relative paths)
function collectFilesRecursive(dir, ext, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  let results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(collectFilesRecursive(full, ext, baseDir));
    } else if (entry.isFile() && (!ext || entry.name.toLowerCase().endsWith(ext))) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results.sort((a, b) => a.localeCompare(b));
}

// Read optional order.json manifest if present inside a module folder
function readOrderManifest(dir) {
  const manifestPath = path.join(dir, 'order.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return Array.isArray(parsed) ? parsed.map(p => String(p).replace(/\\/g, '/')) : null;
  } catch (err) {
    throw new Error(`Invalid JSON in ${manifestPath}: ${err.message}`);
  }
}

// Order discovered files using optional order.json + smart priority rules
function sortByPriority(files, explicitOrder, priorityFn) {
  const fileSet = new Set(files);
  const ordered = [];

  if (explicitOrder) {
    for (const item of explicitOrder) {
      if (!fileSet.has(item)) {
        throw new Error(`File "${item}" listed in order.json does not exist.`);
      }
      ordered.push(item);
      fileSet.delete(item);
    }
  }

  const remaining = Array.from(fileSet).sort((a, b) => {
    const pa = priorityFn(a);
    const pb = priorityFn(b);
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });

  return ordered.concat(remaining);
}

// Recursively resolve <!-- @include relative/path.html --> directives
function resolveHtmlIncludes(filePath, seen = new Set()) {
  const absPath = path.resolve(filePath);
  if (seen.has(absPath)) {
    throw new Error(`Circular HTML include detected: ${absPath}`);
  }
  seen.add(absPath);

  const baseDir = path.dirname(absPath);
  const content = fs.readFileSync(absPath, 'utf8');

  return content.replace(/^[ \t]*<!--\s*@include\s+([^\s]+)\s*-->[ \t]*$/gm, (match, relTarget) => {
    const targetPath = path.resolve(baseDir, relTarget);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`Missing HTML include "${relTarget}" referenced in ${absPath}`);
    }
    return resolveHtmlIncludes(targetPath, new Set(seen)).replace(/\n$/, '');
  });
}

// 1. Copy static assets from public/ -> dist/
function copyPublicAssets() {
  if (!fs.existsSync(publicDir)) return;
  const files = collectFilesRecursive(publicDir, null);
  for (const rel of files) {
    const srcPath = path.join(publicDir, rel);
    const destPath = path.join(distDir, rel);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(srcPath, destPath);
  }
  console.log(`Copied ${files.length} static asset(s) from public/ -> dist/`);
}

// 2. Assemble src/styles/ -> inline stylesheet snippet
function buildStylesheet() {
  const stylesDir = path.join(srcDir, 'styles');
  if (!fs.existsSync(stylesDir)) return '';

  const headSnippets = collectFilesRecursive(stylesDir, '.html').map(rel =>
    fs.readFileSync(path.join(stylesDir, rel), 'utf8').trimEnd()
  );

  const discoveredCss = collectFilesRecursive(stylesDir, '.css');
  const explicitOrder = readOrderManifest(stylesDir);
  const orderedCss = sortByPriority(discoveredCss, explicitOrder, (rel) => {
    const name = path.basename(rel).toLowerCase();
    if (name === 'base.css' || name === 'tokens.css' || name === 'variables.css') return 10;
    if (name === 'layout.css' || name === 'login.css') return 20;
    if (name === 'print.css' || name === 'print-pdf.css') return 80;
    if (name === 'security.css') return 95;
    return 50;
  });

  const cssChunks = orderedCss.map(rel =>
    fs.readFileSync(path.join(stylesDir, rel), 'utf8').trimEnd()
  );

  const parts = [];
  if (headSnippets.length > 0) parts.push(headSnippets.join('\n'));
  if (cssChunks.length > 0) parts.push(`<style>\n${cssChunks.join('\n\n')}\n</style>`);

  console.log(`Bundled ${orderedCss.length} CSS module(s) from src/styles/`);
  return parts.join('\n\n') + '\n';
}

// 3. Assemble src/js/ -> inline script snippet (app.js always last)
function buildJavaScript() {
  const jsDir = path.join(srcDir, 'js');
  if (!fs.existsSync(jsDir)) return '';

  const discoveredJs = collectFilesRecursive(jsDir, '.js');
  const explicitOrder = readOrderManifest(jsDir);
  const orderedJs = sortByPriority(discoveredJs, explicitOrder, (rel) => {
    const name = path.basename(rel).toLowerCase();
    if (name === 'config.js' || name === 'config-api.js') return 10;
    if (name === 'api.js' || name === 'swal-theme.js' || name === 'theme.js') return 20;
    if (name === 'state.js') return 30;
    if (name === 'core.js') return 40;
    if (name === 'router.js') return 45;
    if (name.startsWith('helper') || name.startsWith('util') || rel.startsWith('helpers/')) return 50;
    if (name.startsWith('system') || name.startsWith('seed')) return 55;
    if (name.startsWith('getter') || rel.startsWith('getters/')) return 60;
    if (name.startsWith('action') || rel.startsWith('actions/')) return 70;
    if (name === 'app.js' || name === 'main.js') return 999;
    return 65;
  });

  const jsChunks = orderedJs.map(rel =>
    fs.readFileSync(path.join(jsDir, rel), 'utf8').trimEnd()
  );

  console.log(`Bundled ${orderedJs.length} JS module(s) from src/js/`);
  return `<script>\n${jsChunks.join('\n\n')}\n</script>\n`;
}

// 4. Assemble top-level src/html/*.html -> dist/*.html
function buildHtmlPages(stylesheetContent, javascriptContent) {
  const htmlDir = path.join(srcDir, 'html');
  if (!fs.existsSync(htmlDir)) {
    throw new Error(`Missing source directory: ${htmlDir}`);
  }

  const topFiles = fs.readdirSync(htmlDir).filter(f => f.endsWith('.html'));
  for (const file of topFiles) {
    const entryPath = path.join(htmlDir, file);
    const assembled = resolveHtmlIncludes(entryPath);

    const compiled = assembled
      .replace(/<\?(!?)=\s*include\(['"]Stylesheet['"]\);?\s*\?>/g, () => stylesheetContent)
      .replace(/<\?(!?)=\s*include\(['"]JavaScript['"]\);?\s*\?>/g, () => javascriptContent)
      .replace(/<\?(!?)=\s*serverData\s*\?>/g, () => '{}');

    const outName = file.toLowerCase().replace(/\s+/g, '-');
    const outPath = path.join(distDir, outName);
    fs.writeFileSync(outPath, compiled, 'utf8');
    console.log(`Built src/html/${file} -> dist/${outName}`);
  }
}

async function main() {
  console.log('Starting modular build process...');
  copyPublicAssets();
  const stylesheetContent = buildStylesheet().trimEnd();
  const javascriptContent = buildJavaScript().trimEnd();
  buildHtmlPages(stylesheetContent, javascriptContent);
  console.log('Build completed successfully!');
}

main().catch(err => {
  console.error('Build crashed:', err);
  process.exit(1);
});
