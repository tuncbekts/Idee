const path = require('path');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const { claudeChat } = require('../utils/claude.js');
const { writeFile, ensureDir, fileExists } = require('../utils/fs-helpers.js');

const execFileAsync = promisify(execFile);

class ScreenshotStage {
  constructor() {
    this.id = 'screenshot';
    this.order = 7;
    this.name = 'Screenshot';
    this.description = 'Capture screenshots of the running app';
  }

  async execute(ctx) {
    const { logger, projectDir, idea, architecture } = ctx;
    const screenshotDir = path.join(projectDir, 'assets', 'screenshots');
    await ensureDir(screenshotDir);

    const screenshots = [];

    // Strategy 1: For web apps, try to start server and capture with puppeteer-like approach
    if (['web', 'desktop'].includes(idea.category)) {
      logger.info('Attempting browser-based screenshot...');
      const webResult = await this._captureWeb(ctx, screenshotDir);
      if (webResult) screenshots.push(webResult);
    }

    // Strategy 2: For CLI apps, capture terminal output
    if (['cli', 'api'].includes(idea.category)) {
      logger.info('Capturing CLI output...');
      const cliResult = await this._captureCli(ctx, screenshotDir);
      if (cliResult) screenshots.push(cliResult);
    }

    // Strategy 3: Always generate an ASCII mockup as fallback
    logger.info('Generating visual mockup...');
    const mockupResult = await this._generateMockup(ctx, screenshotDir);
    screenshots.push(mockupResult);

    // Strategy 4: Generate an HTML preview page
    logger.info('Generating HTML preview...');
    const previewResult = await this._generateHtmlPreview(ctx, screenshotDir);
    screenshots.push(previewResult);

    ctx.screenshots = { items: screenshots };
    return ctx.screenshots;
  }

  async _captureWeb(ctx, screenshotDir) {
    const { projectDir, architecture, logger } = ctx;

    try {
      // Start the app in the background
      const cmd = (architecture.buildCommand || 'npm start').split(' ');
      const child = spawn(cmd[0], cmd.slice(1), {
        cwd: projectDir,
        env: { ...process.env, PORT: '3456' },
        stdio: 'pipe',
      });

      // Wait for server to start
      await new Promise(r => setTimeout(r, 3000));

      // Try to fetch the page content
      const { stdout } = await execFileAsync('curl', ['-s', 'http://localhost:3456'], {
        timeout: 10_000,
      });

      child.kill('SIGTERM');

      if (stdout && stdout.length > 0) {
        const htmlPath = path.join(screenshotDir, 'web-capture.html');
        await writeFile(htmlPath, stdout);
        logger.artifact('Web Capture', htmlPath);
        return { type: 'web-capture', path: htmlPath, format: 'html' };
      }
    } catch (err) {
      logger.debug(`Web capture failed: ${err.message}`);
    }
    return null;
  }

  async _captureCli(ctx, screenshotDir) {
    const { projectDir, architecture, logger } = ctx;

    try {
      const helpCmd = 'node';
      const helpArgs = [architecture.entryPoint || 'src/index.js', '--help'];

      const { stdout, stderr } = await execFileAsync(helpCmd, helpArgs, {
        cwd: projectDir,
        timeout: 10_000,
      });

      const output = stdout || stderr || '';
      if (output.length > 0) {
        const cliPath = path.join(screenshotDir, 'cli-output.txt');
        await writeFile(cliPath, output);
        logger.artifact('CLI Output', cliPath);
        return { type: 'cli-output', path: cliPath, format: 'text' };
      }
    } catch (err) {
      logger.debug(`CLI capture failed: ${err.message}`);
    }
    return null;
  }

  async _generateMockup(ctx, screenshotDir) {
    const { idea, logger } = ctx;

    const prompt = `Create an ASCII art mockup showing the main UI/interface of "${idea.name}".
${idea.tagline}
Category: ${idea.category}
Features: ${idea.coreFeatures.join(', ')}

If it's a web app, show the main page layout with borders.
If it's a CLI app, show the terminal output with a typical command.
If it's an API, show a sample request/response.

Make it visually appealing and realistic. Use box-drawing characters.
Return ONLY the ASCII art, no explanation.`;

    const mockup = await claudeChat(prompt, { timeout: 60_000 });
    const mockupPath = path.join(screenshotDir, 'mockup.txt');
    await writeFile(mockupPath, mockup);
    logger.artifact('Mockup', mockupPath);

    return { type: 'mockup', path: mockupPath, format: 'text' };
  }

  async _generateHtmlPreview(ctx, screenshotDir) {
    const { idea, icons, logger } = ctx;

    const prompt = `Create a single-file HTML preview page for the app "${idea.name}".
${idea.tagline}

This is a MARKETING preview page (not the app itself). Include:
- App name and tagline as hero section
- Feature highlights (${idea.coreFeatures.join(', ')})
- A clean, modern design with CSS (all inline, single file)
- A color scheme that matches the app's purpose
- Responsive layout

Return ONLY the complete HTML (<!DOCTYPE html> to </html>). No explanation.`;

    const html = await claudeChat(prompt, { timeout: 60_000 });
    const htmlContent = html.includes('<!DOCTYPE') ? html : `<!DOCTYPE html><html><body><h1>${idea.name}</h1><p>${idea.tagline}</p></body></html>`;

    const previewPath = path.join(screenshotDir, 'preview.html');
    await writeFile(previewPath, htmlContent);
    logger.artifact('HTML Preview', previewPath);

    return { type: 'html-preview', path: previewPath, format: 'html' };
  }
}

module.exports = { ScreenshotStage };
