const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { claudeSession } = require('../utils/claude.js');
const { writeFile, writeJSON } = require('../utils/fs-helpers.js');

const execFileAsync = promisify(execFile);

class BuildFixStage {
  constructor() {
    this.id = 'build-fix';
    this.order = 4;
    this.name = 'Build & Fix';
    this.description = 'Build the project, auto-fix any errors';
  }

  async execute(ctx) {
    const { logger, projectDir, architecture, maxBuildRetries } = ctx;

    // Step 1: Install dependencies
    logger.info('Installing dependencies...');
    await this._npmInstall(projectDir, logger);

    // Step 2: Build/run loop with auto-fix
    let attempt = 0;
    let lastError = null;
    let buildSuccess = false;

    while (attempt < maxBuildRetries) {
      attempt++;
      logger.info(`Build attempt ${attempt}/${maxBuildRetries}...`);

      const buildResult = await this._tryBuild(projectDir, architecture);

      if (buildResult.success) {
        buildSuccess = true;
        logger.success('Build succeeded!');
        break;
      }

      lastError = buildResult.error;
      logger.warn(`Build failed: ${buildResult.error.substring(0, 200)}`);

      if (attempt < maxBuildRetries) {
        logger.info('Asking Claude to fix the errors...');
        await this._autoFix(projectDir, buildResult.error, attempt);
      }
    }

    // Step 3: Run tests
    logger.info('Running tests...');
    const testResult = await this._runTests(projectDir, architecture);

    if (!testResult.success && testResult.error) {
      logger.warn('Tests failed, attempting fix...');
      await this._autoFix(projectDir, `Test failure:\n${testResult.error}`, 1);
      const retryTest = await this._runTests(projectDir, architecture);
      testResult.success = retryTest.success;
      testResult.retried = true;
    }

    const result = {
      buildSuccess,
      buildAttempts: attempt,
      testSuccess: testResult.success,
      lastError: buildSuccess ? null : lastError,
    };

    ctx.buildResult = result;

    // Save build report
    const reportPath = path.join(projectDir, '.idee', 'build-report.json');
    await writeJSON(reportPath, result);
    logger.artifact('Build Report', reportPath);

    if (!buildSuccess) {
      logger.warn(`Build failed after ${maxBuildRetries} attempts`);
    }

    return result;
  }

  async _npmInstall(projectDir, logger) {
    try {
      await execFileAsync('npm', ['install', '--no-audit', '--no-fund'], {
        cwd: projectDir,
        timeout: 120_000,
      });
    } catch (err) {
      logger.warn(`npm install had warnings: ${err.stderr?.substring(0, 200) || ''}`);
    }
  }

  async _tryBuild(projectDir, architecture) {
    const cmd = architecture.buildCommand || 'npm start';
    const [bin, ...args] = cmd.split(' ');

    try {
      // For servers/long-running apps, we just check if it starts without crashing
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: projectDir,
        timeout: 30_000,
        env: { ...process.env, NODE_ENV: 'production' },
      });
      return { success: true, stdout, stderr };
    } catch (err) {
      // Timeout means the app is running (good for servers)
      if (err.killed && err.signal === 'SIGTERM') {
        return { success: true, stdout: 'App started successfully (timed out = running)', stderr: '' };
      }
      return {
        success: false,
        error: `${err.stderr || ''}\n${err.stdout || ''}\n${err.message}`.trim(),
      };
    }
  }

  async _runTests(projectDir, architecture) {
    const cmd = architecture.testCommand || 'npm test';
    const [bin, ...args] = cmd.split(' ');

    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: projectDir,
        timeout: 60_000,
      });
      return { success: true, stdout, stderr };
    } catch (err) {
      return {
        success: false,
        error: `${err.stderr || ''}\n${err.stdout || ''}\n${err.message}`.trim(),
      };
    }
  }

  async _autoFix(projectDir, errorOutput, attempt) {
    const prompt = `The build/test failed with these errors:

\`\`\`
${errorOutput.substring(0, 3000)}
\`\`\`

Fix ALL errors. Read the failing files, understand the errors, and write corrected versions.
Do not add comments explaining what you fixed — just fix the code.
This is auto-fix attempt ${attempt}.`;

    await claudeSession(prompt, {
      cwd: projectDir,
      allowedTools: ['Read', 'Write', 'Edit', 'Bash', 'Glob', 'Grep'],
      timeout: 300_000,
    });
  }
}

module.exports = { BuildFixStage };
