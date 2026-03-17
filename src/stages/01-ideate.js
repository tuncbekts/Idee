const path = require('path');
const { claudeChat } = require('../utils/claude.js');
const { writeJSON, ensureDir } = require('../utils/fs-helpers.js');

class IdeateStage {
  constructor() {
    this.id = 'ideate';
    this.order = 1;
    this.name = 'Ideate';
    this.description = 'Find and refine a unique app idea';
  }

  async execute(ctx) {
    const { logger } = ctx;

    // If user provided an idea seed, refine it; otherwise generate from scratch
    const prompt = ctx.ideaPrompt
      ? this._refinePrompt(ctx.ideaPrompt, ctx.category)
      : this._generatePrompt(ctx.category);

    logger.info('Asking Claude for an app idea...');
    const raw = await claudeChat(prompt, { timeout: 120_000 });

    // Parse the structured response
    const idea = this._parseIdea(raw);
    ctx.idea = idea;

    // Create project directory
    const safeName = idea.slug || idea.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    ctx.projectDir = path.join(ctx.outputDir, safeName);
    await ensureDir(ctx.projectDir);

    // Save idea document
    const ideaPath = path.join(ctx.projectDir, 'idea.json');
    await writeJSON(ideaPath, idea);
    logger.artifact('Idea', ideaPath);

    logger.info(`Idea: ${idea.name}`);
    logger.info(`Tagline: ${idea.tagline}`);

    return idea;
  }

  _generatePrompt(category) {
    const categoryHint = category ? `Category: ${category} app.` : '';
    return `Generate a unique, buildable software project idea. ${categoryHint}

Respond in EXACTLY this JSON format (no markdown, no code fences):
{
  "name": "App Name",
  "slug": "app-name",
  "tagline": "One-line description",
  "category": "web|cli|mobile|api|desktop",
  "problem": "What problem does it solve?",
  "targetAudience": "Who is this for?",
  "coreFeatures": ["feature1", "feature2", "feature3"],
  "techStack": {
    "language": "primary language",
    "framework": "main framework if any",
    "dependencies": ["dep1", "dep2"]
  },
  "uniqueValue": "What makes this different from existing solutions?",
  "mvpScope": "What's the minimum viable version?"
}

Requirements:
- Must be buildable as a complete MVP in a single session
- Should be useful and interesting, not a toy example
- Keep scope realistic — no external API keys required
- Prefer Node.js/JavaScript for maximum compatibility`;
  }

  _refinePrompt(seed, category) {
    const categoryHint = category ? `Category constraint: ${category} app.` : '';
    return `The user wants to build something related to: "${seed}". ${categoryHint}

Refine this into a concrete, buildable project idea.

Respond in EXACTLY this JSON format (no markdown, no code fences):
{
  "name": "App Name",
  "slug": "app-name",
  "tagline": "One-line description",
  "category": "web|cli|mobile|api|desktop",
  "problem": "What problem does it solve?",
  "targetAudience": "Who is this for?",
  "coreFeatures": ["feature1", "feature2", "feature3"],
  "techStack": {
    "language": "primary language",
    "framework": "main framework if any",
    "dependencies": ["dep1", "dep2"]
  },
  "uniqueValue": "What makes this different from existing solutions?",
  "mvpScope": "What's the minimum viable version?"
}

Requirements:
- Must be buildable as a complete MVP in a single session
- Keep scope realistic — no external API keys required
- Prefer Node.js/JavaScript for maximum compatibility`;
  }

  _parseIdea(raw) {
    // Try to extract JSON from the response
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Failed to parse idea — Claude did not return valid JSON');
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch (err) {
      throw new Error(`Failed to parse idea JSON: ${err.message}`);
    }
  }
}

module.exports = { IdeateStage };
