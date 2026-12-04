const fs = require('fs');
const path = require('path');
const https = require('https');

const rootDir = __dirname;
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

// Ensure dist directory exists
if (!fs.existsSync(distDir)) {
    fs.mkdirSync(distDir, { recursive: true });
}

// Helper to download a fallback icon
function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(dest);
        https.get(url, (response) => {
            if (response.statusCode !== 200) {
                reject(new Error(`Failed to download: status ${response.statusCode}`));
                return;
            }
            response.pipe(file);
            file.on('finish', () => {
                file.close();
                resolve();
            });
        }).on('error', (err) => {
            fs.unlink(dest, () => {});
            reject(err);
        });
    });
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
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith(ext)) {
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

// 1. Bundle src/styles/ -> Stylesheet.html (auto-discovers *.css + optional fonts.html)
function buildStylesheet() {
    const stylesDir = path.join(srcDir, 'styles');
    if (!fs.existsSync(stylesDir)) {
        const legacy = path.join(rootDir, 'Stylesheet.html');
        return fs.existsSync(legacy) ? fs.readFileSync(legacy, 'utf8') : '';
    }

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

    const assembled = parts.join('\n\n') + '\n';
    fs.writeFileSync(path.join(rootDir, 'Stylesheet.html'), assembled, 'utf8');
    console.log(`Bundled ${orderedCss.length} CSS module(s) -> Stylesheet.html`);
    return assembled;
}

// 2. Bundle src/js/ -> JavaScript.html (auto-discovers *.js recursively, app.js always last)
function buildJavaScript() {
    const jsDir = path.join(srcDir, 'js');
    if (!fs.existsSync(jsDir)) {
        const legacy = path.join(rootDir, 'JavaScript.html');
        return fs.existsSync(legacy) ? fs.readFileSync(legacy, 'utf8') : '';
    }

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

    const assembled = `<script>\n${jsChunks.join('\n\n')}\n</script>\n`;
    fs.writeFileSync(path.join(rootDir, 'JavaScript.html'), assembled, 'utf8');
    console.log(`Bundled ${orderedJs.length} JS module(s) -> JavaScript.html`);
    return assembled;
}

// 3. Bundle top-level src/html/*.html -> Root Apps Script HTML files
function buildHtmlPages() {
    const htmlDir = path.join(srcDir, 'html');
    const pages = [];

    if (fs.existsSync(htmlDir)) {
        const topFiles = fs.readdirSync(htmlDir).filter(f => f.endsWith('.html'));
        for (const file of topFiles) {
            const entryPath = path.join(htmlDir, file);
            const assembled = resolveHtmlIncludes(entryPath);
            // Capitalize first letter for Apps Script root file (index.html -> Index.html)
            const gasName = file.charAt(0).toUpperCase() + file.slice(1);
            fs.writeFileSync(path.join(rootDir, gasName), assembled, 'utf8');
            console.log(`Bundled src/html/${file} -> ${gasName}`);
            pages.push({ sourceName: gasName, content: assembled });
        }
        return pages;
    }

    // Legacy fallback: read root *.html files directly
    const rootHtml = fs.readdirSync(rootDir).filter(
        f => f.endsWith('.html') && f !== 'Stylesheet.html' && f !== 'JavaScript.html'
    );
    for (const file of rootHtml) {
        pages.push({
            sourceName: file,
            content: fs.readFileSync(path.join(rootDir, file), 'utf8')
        });
    }
    return pages;
}

async function main() {
    console.log('Starting modular build process...');

    // 1. Setup App Logo & Favicon (SVG + PNG Pipeline)
    const { execSync } = require('child_process');
    const localSvgFavicon = path.join(rootDir, 'favicon.svg');
    const localSvgLogo192 = path.join(rootDir, 'logo-192.svg');
    const localSvgLogo512 = path.join(rootDir, 'logo-512.svg');
    const localPngFavicon = path.join(rootDir, 'favicon.png');
    const localPngLogo192 = path.join(rootDir, 'logo-192.png');
    const localPngLogo512 = path.join(rootDir, 'logo-512.png');
    const localLogo = path.join(rootDir, 'logo.png');
    const localFavIco = path.join(rootDir, 'favicon.ico');
    const logoUrl = 'https://cdn-icons-png.flaticon.com/512/2331/2331970.png'; // fallback icon

    const faviconSvgPath = path.join(distDir, 'favicon.svg');
    const logo192SvgPath = path.join(distDir, 'logo-192.svg');
    const logo512SvgPath = path.join(distDir, 'logo-512.svg');
    const faviconPngPath = path.join(distDir, 'favicon.png');
    const logo192PngPath = path.join(distDir, 'logo-192.png');
    const logo512PngPath = path.join(distDir, 'logo-512.png');

    try {
        if (fs.existsSync(localSvgFavicon)) {
            fs.copyFileSync(localSvgFavicon, faviconSvgPath);
            console.log('Copied favicon.svg to dist');
        }
        if (fs.existsSync(localSvgLogo192)) {
            fs.copyFileSync(localSvgLogo192, logo192SvgPath);
            console.log('Copied logo-192.svg to dist');
        }
        if (fs.existsSync(localSvgLogo512)) {
            fs.copyFileSync(localSvgLogo512, logo512SvgPath);
            console.log('Copied logo-512.svg to dist');
        }

        const genScript = path.join(rootDir, 'generate-icons.js');
        const needsPng = (fs.existsSync(localSvgFavicon) && !fs.existsSync(localPngFavicon)) ||
                         (fs.existsSync(localSvgLogo192) && !fs.existsSync(localPngLogo192)) ||
                         (fs.existsSync(localSvgLogo512) && !fs.existsSync(localPngLogo512));

        if (needsPng && fs.existsSync(genScript)) {
            console.log('Running generate-icons.js to produce PNG icons...');
            try {
                execSync('node generate-icons.js', { cwd: rootDir, stdio: 'inherit' });
            } catch (genErr) {
                console.warn('generate-icons.js execution skipped/failed:', genErr.message);
            }
        }

        if (fs.existsSync(localPngFavicon)) {
            fs.copyFileSync(localPngFavicon, faviconPngPath);
            console.log('Copied favicon.png to dist');
        } else if (fs.existsSync(localLogo)) {
            fs.copyFileSync(localLogo, faviconPngPath);
        }

        if (fs.existsSync(localPngLogo192)) {
            fs.copyFileSync(localPngLogo192, logo192PngPath);
            console.log('Copied logo-192.png to dist');
        } else if (fs.existsSync(localLogo)) {
            fs.copyFileSync(localLogo, logo192PngPath);
        }

        if (fs.existsSync(localPngLogo512)) {
            fs.copyFileSync(localPngLogo512, logo512PngPath);
            console.log('Copied logo-512.png to dist');
        } else if (fs.existsSync(localLogo)) {
            fs.copyFileSync(localLogo, logo512PngPath);
        }

        if (fs.existsSync(localLogo)) {
            fs.copyFileSync(localLogo, path.join(distDir, 'logo.png'));
            console.log('Copied logo.png to dist');
        }
        if (fs.existsSync(localFavIco)) {
            fs.copyFileSync(localFavIco, path.join(distDir, 'favicon.ico'));
            console.log('Copied favicon.ico to dist');
        }

        if (!fs.existsSync(logo192PngPath) && !fs.existsSync(logo192SvgPath)) {
            console.log('PWA icons missing. Downloading from fallback URL...');
            await downloadFile(logoUrl, logo512PngPath);
            fs.copyFileSync(logo512PngPath, logo192PngPath);
        }
        if (!fs.existsSync(faviconPngPath) && !fs.existsSync(faviconSvgPath)) {
            if (fs.existsSync(logo192PngPath)) {
                fs.copyFileSync(logo192PngPath, faviconPngPath);
            }
        }

        console.log('PWA icons and favicon setup completed successfully.');
    } catch (err) {
        console.error('Failed to set up PWA icons and favicon:', err.message);
    }

    // 2. Copy manifest.json and sw.js to dist
    for (const staticFile of ['manifest.json', 'sw.js']) {
        const srcPath = path.join(rootDir, staticFile);
        if (fs.existsSync(srcPath)) {
            fs.copyFileSync(srcPath, path.join(distDir, staticFile));
            console.log(`Copied ${staticFile} to dist`);
        }
    }

    // 3. Bundle modular src/ -> root Apps Script files + dist/*.html
    const stylesheetContent = buildStylesheet().trimEnd();
    const javascriptContent = buildJavaScript().trimEnd();
    const pages = buildHtmlPages();

    for (const page of pages) {
        let compiled = page.content
            .replace(/<\?(!?)=\s*include\(['"]Stylesheet['"]\);?\s*\?>/g, () => stylesheetContent)
            .replace(/<\?(!?)=\s*include\(['"]JavaScript['"]\);?\s*\?>/g, () => javascriptContent)
            .replace(/<\?(!?)=\s*serverData\s*\?>/g, () => '{}');

        const outName = page.sourceName.toLowerCase().replace(/\s+/g, '-');
        const outPath = path.join(distDir, outName);
        fs.writeFileSync(outPath, compiled, 'utf8');
        console.log(`Saved compiled file to: dist/${outName}`);
    }

    console.log('Build completed successfully!');
}

main().catch(err => {
    console.error('Build crashed:', err);
    process.exit(1);
});
