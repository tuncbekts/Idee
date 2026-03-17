const path = require('path');
const { claudeChat } = require('../utils/claude.js');
const { writeFile, ensureDir } = require('../utils/fs-helpers.js');

class IconStage {
  constructor() {
    this.id = 'icons';
    this.order = 6;
    this.name = 'Icons';
    this.description = 'Generate app icons and favicon';
  }

  async execute(ctx) {
    const { logger, projectDir, idea } = ctx;
    const iconsDir = path.join(projectDir, 'assets', 'icons');
    await ensureDir(iconsDir);

    logger.info('Generating SVG icons...');

    // Generate a main app icon as SVG
    const iconPrompt = `Generate an SVG icon for an app called "${idea.name}".
Description: ${idea.tagline}
Category: ${idea.category}

Requirements:
- Clean, modern, minimalist design
- Works at small sizes (16x16) and large sizes (512x512)
- Use a distinctive shape or symbol that represents the app's purpose
- Use 2-3 colors maximum
- Must be a valid SVG

Return ONLY the SVG code, nothing else. Start with <svg and end with </svg>.
The viewBox should be "0 0 512 512".`;

    const mainIconSvg = await claudeChat(iconPrompt, { timeout: 60_000 });
    const svgContent = this._extractSvg(mainIconSvg);

    // Save main icon
    const mainIconPath = path.join(iconsDir, 'icon.svg');
    await writeFile(mainIconPath, svgContent);
    logger.artifact('Main Icon', mainIconPath);

    // Generate a favicon (smaller, simpler)
    const faviconPrompt = `Generate a simplified 32x32 favicon version of this concept:
App: "${idea.name}" - ${idea.tagline}

Return ONLY the SVG code. viewBox should be "0 0 32 32".
Keep it extremely simple — must be recognizable at 16x16 pixels.
Start with <svg and end with </svg>.`;

    const faviconSvg = await claudeChat(faviconPrompt, { timeout: 60_000 });
    const faviconContent = this._extractSvg(faviconSvg);

    const faviconPath = path.join(iconsDir, 'favicon.svg');
    await writeFile(faviconPath, faviconContent);
    logger.artifact('Favicon', faviconPath);

    // Generate a monochrome version for dark/light themes
    const monoPrompt = `Take the concept of an icon for "${idea.name}" (${idea.tagline}) and create a monochrome (single color: #333333) version.
Return ONLY the SVG code. viewBox "0 0 512 512". Start with <svg end with </svg>.`;

    const monoSvg = await claudeChat(monoPrompt, { timeout: 60_000 });
    const monoContent = this._extractSvg(monoSvg);

    const monoPath = path.join(iconsDir, 'icon-mono.svg');
    await writeFile(monoPath, monoContent);
    logger.artifact('Mono Icon', monoPath);

    const result = {
      icons: [
        { type: 'main', path: mainIconPath, format: 'svg' },
        { type: 'favicon', path: faviconPath, format: 'svg' },
        { type: 'monochrome', path: monoPath, format: 'svg' },
      ],
    };

    ctx.icons = result;
    return result;
  }

  _extractSvg(raw) {
    const svgMatch = raw.match(/<svg[\s\S]*<\/svg>/);
    if (svgMatch) return svgMatch[0];
    // If no match, wrap in basic SVG
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="64" fill="#4A90D9"/>
  <text x="256" y="300" text-anchor="middle" font-size="200" fill="white" font-family="sans-serif">?</text>
</svg>`;
  }
}

module.exports = { IconStage };
