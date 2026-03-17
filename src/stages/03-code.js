const path = require('path');
const { claudeSession } = require('../utils/claude.js');
const { writeFile, writeJSON, ensureDir } = require('../utils/fs-helpers.js');

class CodeStage {
  constructor() {
    this.id = 'code';
    this.order = 3;
    this.name = 'Code';
    this.description = 'Generate the complete codebase';
  }

  async execute(ctx) {
    const { logger, idea, architecture, projectDir } = ctx;

    logger.info('Generating codebase...');

    const files = Object.keys(architecture.fileTree);
    const totalFiles = files.length;

    // Use Claude to generate the entire project in one session
    // This ensures consistency across files
    const prompt = this._buildCodePrompt(idea, architecture);

    logger.info(`Generating ${totalFiles} files...`);

    const result = await claudeSession(prompt, {
      cwd: projectDir,
      allowedTools: ['Write', 'Edit', 'Bash'],
      timeout: 600_000, // 10 min for code generation
      onOutput: (chunk) => {
        if (ctx.verbose) process.stdout.write(chunk);
      },
    });

    // Verify that key files were created
    const manifest = await this._verifyFiles(projectDir, architecture);
    ctx.codeManifest = manifest;

    // Save generation log
    const logPath = path.join(projectDir, '.idee', 'codegen-log.txt');
    await writeFile(logPath, result);

    const manifestPath = path.join(projectDir, '.idee', 'manifest.json');
    await writeJSON(manifestPath, manifest);

    logger.info(`Files created: ${manifest.created}/${totalFiles}`);
    if (manifest.missing.length > 0) {
      logger.warn(`Missing files: ${manifest.missing.join(', ')}`);
    }

    return manifest;
  }

  _buildCodePrompt(idea, architecture) {
    const fileDescriptions = Object.entries(architecture.fileTree)
      .map(([file, desc]) => `  - ${file}: ${desc}`)
      .join('\n');

    return `You are a senior developer. Generate a COMPLETE, WORKING codebase for this project.

PROJECT: ${idea.name}
DESCRIPTION: ${idea.tagline}
CATEGORY: ${idea.category}
FEATURES: ${idea.coreFeatures.join(', ')}
TECH STACK: ${idea.techStack.language} / ${idea.techStack.framework || 'vanilla'}
MVP SCOPE: ${idea.mvpScope}

ARCHITECTURE OVERVIEW: ${architecture.overview}
PATTERNS: ${architecture.patterns.join(', ')}

FILES TO CREATE:
${fileDescriptions}

DATA MODELS:
${JSON.stringify(architecture.dataModels, null, 2)}

KEY MODULES:
${JSON.stringify(architecture.keyModules, null, 2)}

INSTRUCTIONS:
1. Create EVERY file listed above — do not skip any
2. Write complete, production-quality code — no placeholders or TODOs
3. package.json must have correct dependencies and working scripts
4. The app must work with: npm install && ${architecture.buildCommand || 'npm start'}
5. Include proper error handling
6. Write at least basic tests that actually pass
7. Use modern JavaScript/Node.js best practices
8. Add a .gitignore file

Write all files now. Use the Write tool for each file.`;
  }

  async _verifyFiles(projectDir, architecture) {
    const fs = require('fs/promises');
    const expected = Object.keys(architecture.fileTree);
    const created = [];
    const missing = [];

    for (const file of expected) {
      const fullPath = path.join(projectDir, file);
      try {
        await fs.access(fullPath);
        created.push(file);
      } catch {
        missing.push(file);
      }
    }

    return {
      expected: expected.length,
      created: created.length,
      missing,
      files: created,
    };
  }
}

module.exports = { CodeStage };
