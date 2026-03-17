#!/usr/bin/env node

const { Pipeline } = require('../src/pipeline.js');
const { parseArgs } = require('../src/utils/args.js');
const { Logger } = require('../src/utils/logger.js');

const args = parseArgs(process.argv.slice(2));
const logger = new Logger(args.verbose);

async function main() {
  logger.banner();

  const pipeline = new Pipeline({
    outputDir: args.output || './output',
    ideaPrompt: args.idea || null,
    category: args.category || null,
    skipStages: args.skip ? args.skip.split(',') : [],
    verbose: args.verbose || false,
    maxBuildRetries: args.retries ? parseInt(args.retries) : 3,
  });

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (args.stages) {
    pipeline.printStages();
    process.exit(0);
  }

  try {
    const result = await pipeline.run();
    logger.success('\nPipeline completed successfully!');
    logger.info(`Output: ${result.outputDir}`);
    logger.info(`Duration: ${result.duration}`);
  } catch (err) {
    logger.error(`Pipeline failed: ${err.message}`);
    if (args.verbose) logger.error(err.stack);
    process.exit(1);
  }
}

function printHelp() {
  console.log(`
  idee - AI-Powered Development Pipeline

  Usage:
    idee [options]

  Options:
    --idea <prompt>      Seed idea or domain (default: AI generates one)
    --category <cat>     App category: web, cli, mobile, api, desktop
    --output <dir>       Output directory (default: ./output)
    --skip <stages>      Comma-separated stages to skip
    --retries <n>        Max build fix retries (default: 3)
    --stages             List all pipeline stages
    --verbose            Verbose output
    --help               Show this help

  Stages:
    1. ideate        Find and refine an app idea
    2. architect     Design system architecture
    3. code          Generate the codebase
    4. build-fix     Build, test, and auto-fix errors
    5. review        Independent code review (fresh perspective)
    6. icons         Generate app icons
    7. screenshot    Capture screenshots
    8. marketing     Write marketing copy
    9. package       Prepare final package for distribution

  Examples:
    idee                              # Full auto pipeline
    idee --idea "pomodoro timer"      # Start with a specific idea
    idee --category cli --skip icons  # CLI app, skip icon generation
`);
}

main();
