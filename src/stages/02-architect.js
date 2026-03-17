const path = require('path');
const { claudeChat } = require('../utils/claude.js');
const { writeJSON, writeFile } = require('../utils/fs-helpers.js');

class ArchitectStage {
  constructor() {
    this.id = 'architect';
    this.order = 2;
    this.name = 'Architect';
    this.description = 'Design the system architecture and file structure';
  }

  async execute(ctx) {
    const { logger, idea, projectDir } = ctx;

    logger.info('Designing architecture...');

    const prompt = `You are a software architect. Design the complete architecture for this project:

Project: ${idea.name}
Description: ${idea.tagline}
Category: ${idea.category}
Core Features: ${idea.coreFeatures.join(', ')}
Tech Stack: ${idea.techStack.language} / ${idea.techStack.framework || 'none'}
MVP Scope: ${idea.mvpScope}

Respond in EXACTLY this JSON format (no markdown, no code fences):
{
  "overview": "High-level architecture description",
  "patterns": ["pattern1", "pattern2"],
  "fileTree": {
    "src/index.js": "Entry point - app initialization and startup",
    "src/config.js": "Configuration management",
    "package.json": "Project manifest with dependencies"
  },
  "dataModels": [
    {
      "name": "ModelName",
      "fields": {"field1": "type", "field2": "type"},
      "purpose": "What this model represents"
    }
  ],
  "keyModules": [
    {
      "name": "module-name",
      "responsibility": "What this module does",
      "exports": ["function1", "function2"],
      "dependencies": ["other-module"]
    }
  ],
  "buildCommand": "npm start",
  "testCommand": "npm test",
  "entryPoint": "src/index.js"
}

Rules:
- File tree must include EVERY file needed for a working MVP
- Each file gets a one-line description of its purpose
- Keep it simple — no over-engineering
- Include package.json with all needed dependencies
- Include at least one test file
- The app must be runnable with a single command`;

    const raw = await claudeChat(prompt, { timeout: 180_000 });
    const architecture = this._parseArchitecture(raw);
    ctx.architecture = architecture;

    // Save architecture document
    const archPath = path.join(projectDir, 'architecture.json');
    await writeJSON(archPath, architecture);
    logger.artifact('Architecture', archPath);

    // Generate a visual file tree
    const treeStr = this._renderTree(architecture.fileTree);
    const treePath = path.join(projectDir, 'file-tree.txt');
    await writeFile(treePath, treeStr);
    logger.artifact('File Tree', treePath);

    const fileCount = Object.keys(architecture.fileTree).length;
    logger.info(`Architecture: ${architecture.patterns.join(', ')}`);
    logger.info(`Files planned: ${fileCount}`);

    return architecture;
  }

  _parseArchitecture(raw) {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Failed to parse architecture — no JSON found');
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch (err) {
      throw new Error(`Failed to parse architecture JSON: ${err.message}`);
    }
  }

  _renderTree(fileTree) {
    const files = Object.keys(fileTree).sort();
    const lines = ['Project File Tree', '='.repeat(40), ''];

    for (const file of files) {
      const depth = file.split('/').length - 1;
      const indent = '  '.repeat(depth);
      const name = file.split('/').pop();
      lines.push(`${indent}├── ${name}`);
      lines.push(`${indent}│   ${fileTree[file]}`);
    }

    return lines.join('\n');
  }
}

module.exports = { ArchitectStage };
