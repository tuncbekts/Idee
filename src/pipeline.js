const path = require('path');
const { Logger } = require('./utils/logger.js');
const { ensureDir, writeJSON, timestamp } = require('./utils/fs-helpers.js');

// Stage imports
const { IdeateStage } = require('./stages/01-ideate.js');
const { ArchitectStage } = require('./stages/02-architect.js');
const { CodeStage } = require('./stages/03-code.js');
const { BuildFixStage } = require('./stages/04-build-fix.js');
const { ReviewStage } = require('./stages/05-review.js');
const { IconStage } = require('./stages/06-icons.js');
const { ScreenshotStage } = require('./stages/07-screenshot.js');
const { MarketingStage } = require('./stages/08-marketing.js');
const { PackageStage } = require('./stages/09-package.js');

class Pipeline {
  constructor(options = {}) {
    this.outputDir = path.resolve(options.outputDir || './output');
    this.ideaPrompt = options.ideaPrompt || null;
    this.category = options.category || null;
    this.skipStages = new Set(options.skipStages || []);
    this.verbose = options.verbose || false;
    this.maxBuildRetries = options.maxBuildRetries || 3;
    this.logger = new Logger(this.verbose);

    // Pipeline context — shared state between stages
    this.context = {
      outputDir: this.outputDir,
      projectDir: null,       // set after ideation
      idea: null,             // from stage 1
      architecture: null,     // from stage 2
      codeManifest: null,     // from stage 3
      buildResult: null,      // from stage 4
      reviewReport: null,     // from stage 5
      icons: null,            // from stage 6
      screenshots: null,      // from stage 7
      marketing: null,        // from stage 8
      package: null,          // from stage 9
    };

    this.stages = [
      new IdeateStage(),
      new ArchitectStage(),
      new CodeStage(),
      new BuildFixStage(),
      new ReviewStage(),
      new IconStage(),
      new ScreenshotStage(),
      new MarketingStage(),
      new PackageStage(),
    ];
  }

  printStages() {
    console.log('\nPipeline Stages:\n');
    for (const stage of this.stages) {
      const skip = this.skipStages.has(stage.id) ? ' (SKIPPED)' : '';
      console.log(`  ${stage.order}. ${stage.name}${skip}`);
      console.log(`     ${stage.description}\n`);
    }
  }

  async run() {
    const startTime = Date.now();
    await ensureDir(this.outputDir);

    // Inject initial config into context
    this.context.ideaPrompt = this.ideaPrompt;
    this.context.category = this.category;
    this.context.maxBuildRetries = this.maxBuildRetries;
    this.context.verbose = this.verbose;
    this.context.logger = this.logger;

    const results = {};

    for (const stage of this.stages) {
      if (this.skipStages.has(stage.id)) {
        this.logger.warn(`Skipping stage: ${stage.name}`);
        continue;
      }

      this.logger.stage(stage.order, stage.name, stage.description);

      try {
        const stageStart = Date.now();
        const result = await stage.execute(this.context);
        const stageDuration = ((Date.now() - stageStart) / 1000).toFixed(1);

        results[stage.id] = {
          success: true,
          duration: `${stageDuration}s`,
          output: result,
        };

        this.logger.success(`${stage.name} completed in ${stageDuration}s`);
      } catch (err) {
        results[stage.id] = {
          success: false,
          error: err.message,
        };

        this.logger.error(`${stage.name} failed: ${err.message}`);

        // Critical stages that must pass
        if (['ideate', 'architect', 'code'].includes(stage.id)) {
          throw new Error(`Critical stage "${stage.name}" failed: ${err.message}`);
        }

        this.logger.warn('Continuing with remaining stages...');
      }
    }

    const totalDuration = ((Date.now() - startTime) / 1000).toFixed(1);

    // Save pipeline report
    const report = {
      timestamp: new Date().toISOString(),
      duration: `${totalDuration}s`,
      idea: this.context.idea,
      stages: results,
    };

    const reportPath = path.join(this.outputDir, 'pipeline-report.json');
    await writeJSON(reportPath, report);
    this.logger.artifact('Report', reportPath);

    return {
      outputDir: this.outputDir,
      duration: `${totalDuration}s`,
      report,
    };
  }
}

module.exports = { Pipeline };
