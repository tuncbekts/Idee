const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { writeFile, writeJSON, ensureDir, copyDir, fileExists } = require('../utils/fs-helpers.js');
const fs = require('fs/promises');

const execFileAsync = promisify(execFile);

class PackageStage {
  constructor() {
    this.id = 'package';
    this.order = 9;
    this.name = 'Package';
    this.description = 'Prepare the final distributable package';
  }

  async execute(ctx) {
    const { logger, projectDir, idea, outputDir } = ctx;

    logger.info('Preparing final package...');

    // Step 1: Clean up dev artifacts
    await this._cleanup(projectDir, logger);

    // Step 2: Ensure .gitignore exists
    await this._ensureGitignore(projectDir);

    // Step 3: Update package.json with marketing metadata
    await this._updatePackageJson(ctx);

    // Step 4: Create LICENSE file
    await this._createLicense(projectDir, idea);
    logger.artifact('License', path.join(projectDir, 'LICENSE'));

    // Step 5: Create the distributable archive
    const archivePath = await this._createArchive(projectDir, idea, outputDir, logger);

    // Step 6: Generate a manifest of everything included
    const manifest = await this._generateManifest(projectDir);
    const manifestPath = path.join(projectDir, '.idee', 'package-manifest.json');
    await writeJSON(manifestPath, manifest);
    logger.artifact('Manifest', manifestPath);

    // Step 7: Write a summary
    const summary = this._buildSummary(ctx, manifest, archivePath);
    const summaryPath = path.join(outputDir, 'SUMMARY.md');
    await writeFile(summaryPath, summary);
    logger.artifact('Summary', summaryPath);

    const result = {
      archivePath,
      manifest,
      totalFiles: manifest.totalFiles,
      totalSize: manifest.totalSize,
    };

    ctx.package = result;
    return result;
  }

  async _cleanup(projectDir, logger) {
    const devArtifacts = ['.idee/codegen-log.txt'];
    for (const artifact of devArtifacts) {
      const fullPath = path.join(projectDir, artifact);
      if (await fileExists(fullPath)) {
        // Keep the file but note it's a dev artifact
        logger.debug(`Dev artifact: ${artifact}`);
      }
    }
  }

  async _ensureGitignore(projectDir) {
    const gitignorePath = path.join(projectDir, '.gitignore');
    if (!(await fileExists(gitignorePath))) {
      await writeFile(gitignorePath, [
        'node_modules/',
        '.env',
        '.env.local',
        'dist/',
        'coverage/',
        '*.log',
        '.DS_Store',
        'thumbs.db',
        '',
      ].join('\n'));
    }
  }

  async _updatePackageJson(ctx) {
    const { projectDir, idea, marketing } = ctx;
    const pkgPath = path.join(projectDir, 'package.json');

    if (!(await fileExists(pkgPath))) return;

    try {
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));

      pkg.description = marketing?.shortDescription || idea.tagline;
      pkg.keywords = marketing?.keywords || [];
      pkg.author = pkg.author || '';
      pkg.license = pkg.license || 'MIT';
      pkg.repository = pkg.repository || '';

      await writeJSON(pkgPath, pkg);
    } catch {
      // Non-critical, skip
    }
  }

  async _createLicense(projectDir, idea) {
    const year = new Date().getFullYear();
    const license = `MIT License

Copyright (c) ${year} ${idea.name}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
    await writeFile(path.join(projectDir, 'LICENSE'), license);
  }

  async _createArchive(projectDir, idea, outputDir, logger) {
    const archiveName = `${idea.slug || 'project'}-v1.0.0.tar.gz`;
    const archivePath = path.join(outputDir, archiveName);
    const projectName = path.basename(projectDir);

    try {
      await execFileAsync('tar', [
        'czf', archivePath,
        '--exclude=node_modules',
        '--exclude=.git',
        '-C', path.dirname(projectDir),
        projectName,
      ], { timeout: 30_000 });

      logger.artifact('Archive', archivePath);
      return archivePath;
    } catch (err) {
      logger.warn(`Archive creation failed: ${err.message}`);
      return null;
    }
  }

  async _generateManifest(projectDir) {
    const files = [];
    let totalSize = 0;

    async function walk(dir, prefix = '') {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const fullPath = path.join(dir, entry.name);
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;

        if (entry.isDirectory()) {
          await walk(fullPath, relPath);
        } else {
          const stat = await fs.stat(fullPath);
          files.push({ path: relPath, size: stat.size });
          totalSize += stat.size;
        }
      }
    }

    await walk(projectDir);

    return {
      totalFiles: files.length,
      totalSize: `${(totalSize / 1024).toFixed(1)} KB`,
      files,
    };
  }

  _buildSummary(ctx, manifest, archivePath) {
    const { idea, architecture, buildResult, reviewReport, marketing } = ctx;

    return `# ${idea.name} — Pipeline Summary

> ${idea.tagline}

## Pipeline Results

| Stage | Result |
|-------|--------|
| Idea | ${idea.name} (${idea.category}) |
| Architecture | ${architecture?.patterns?.join(', ') || 'N/A'} |
| Code | ${manifest.totalFiles} files, ${manifest.totalSize} |
| Build | ${buildResult?.buildSuccess ? 'PASS' : 'FAIL'} (${buildResult?.buildAttempts || 0} attempts) |
| Tests | ${buildResult?.testSuccess ? 'PASS' : 'FAIL'} |
| Review | ${reviewReport?.overallScore || 'N/A'}/10 |
| Package | ${archivePath ? path.basename(archivePath) : 'N/A'} |

## Features
${idea.coreFeatures.map(f => `- ${f}`).join('\n')}

## Quick Start
\`\`\`bash
cd ${idea.slug || 'project'}
npm install
${architecture?.buildCommand || 'npm start'}
\`\`\`

## Marketing
**ProductHunt:** ${marketing?.productHuntTagline || idea.tagline}
**Social:** ${marketing?.socialPost || ''}

---
Generated by IDEE Pipeline v1.0.0
`;
  }
}

module.exports = { PackageStage };
