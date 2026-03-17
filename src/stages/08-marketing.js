const path = require('path');
const { claudeChat } = require('../utils/claude.js');
const { writeFile, writeJSON } = require('../utils/fs-helpers.js');

class MarketingStage {
  constructor() {
    this.id = 'marketing';
    this.order = 8;
    this.name = 'Marketing';
    this.description = 'Write marketing copy, README, and store listing';
  }

  async execute(ctx) {
    const { logger, projectDir, idea, reviewReport } = ctx;

    logger.info('Writing marketing materials...');

    // Generate comprehensive marketing package
    const prompt = `Write a complete marketing package for this software project:

App: ${idea.name}
Tagline: ${idea.tagline}
Category: ${idea.category}
Features: ${idea.coreFeatures.join(', ')}
Target Audience: ${idea.targetAudience}
Unique Value: ${idea.uniqueValue}
${reviewReport ? `Code Quality Score: ${reviewReport.overallScore}/10` : ''}

Respond in EXACTLY this JSON format (no markdown, no code fences):
{
  "readme": "Full README.md content with badges, install instructions, features, usage, etc.",
  "shortDescription": "One-line description for package managers (max 100 chars)",
  "longDescription": "2-3 paragraph description for store/listing pages",
  "features": [
    {"title": "Feature Name", "description": "What it does and why it matters"}
  ],
  "keywords": ["keyword1", "keyword2"],
  "callToAction": "Primary CTA text",
  "socialPost": "Ready-to-post tweet/social media text (max 280 chars)",
  "productHuntTagline": "Catchy ProductHunt-style tagline",
  "changelog": "## v1.0.0\\n- Initial release with core features"
}`;

    const raw = await claudeChat(prompt, { timeout: 120_000 });
    const marketing = this._parseMarketing(raw);
    ctx.marketing = marketing;

    // Write README.md to project root
    if (marketing.readme) {
      const readmePath = path.join(projectDir, 'README.md');
      await writeFile(readmePath, marketing.readme);
      logger.artifact('README', readmePath);
    }

    // Write CHANGELOG.md
    if (marketing.changelog) {
      const changelogPath = path.join(projectDir, 'CHANGELOG.md');
      await writeFile(changelogPath, marketing.changelog);
      logger.artifact('Changelog', changelogPath);
    }

    // Save full marketing package
    const marketingPath = path.join(projectDir, '.idee', 'marketing.json');
    await writeJSON(marketingPath, marketing);
    logger.artifact('Marketing Package', marketingPath);

    // Write a standalone listing page
    const listingHtml = this._generateListing(idea, marketing);
    const listingPath = path.join(projectDir, 'assets', 'listing.html');
    await writeFile(listingPath, listingHtml);
    logger.artifact('Store Listing', listingPath);

    logger.info(`Tagline: ${marketing.productHuntTagline || idea.tagline}`);
    logger.info(`Keywords: ${(marketing.keywords || []).join(', ')}`);

    return marketing;
  }

  _parseMarketing(raw) {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { readme: raw, shortDescription: '', longDescription: raw };
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      return { readme: raw, shortDescription: '', longDescription: raw };
    }
  }

  _generateListing(idea, marketing) {
    const features = (marketing.features || [])
      .map(f => `<div class="feature"><h3>${f.title}</h3><p>${f.description}</p></div>`)
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${idea.name} - ${idea.tagline}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a1a2e; }
    .hero { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 80px 20px; text-align: center; }
    .hero h1 { font-size: 3rem; margin-bottom: 16px; }
    .hero .tagline { font-size: 1.4rem; opacity: 0.9; margin-bottom: 32px; }
    .hero .cta { display: inline-block; background: white; color: #667eea; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 1.1rem; }
    .features { max-width: 900px; margin: 60px auto; padding: 0 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 30px; }
    .feature { padding: 24px; border-radius: 12px; background: #f8f9fa; }
    .feature h3 { margin-bottom: 8px; color: #667eea; }
    .description { max-width: 700px; margin: 40px auto; padding: 0 20px; font-size: 1.1rem; line-height: 1.7; text-align: center; color: #555; }
    .footer { text-align: center; padding: 40px; color: #888; font-size: 0.9rem; }
  </style>
</head>
<body>
  <section class="hero">
    <h1>${idea.name}</h1>
    <p class="tagline">${idea.tagline}</p>
    <a href="#" class="cta">${marketing.callToAction || 'Get Started'}</a>
  </section>
  <p class="description">${marketing.longDescription || ''}</p>
  <section class="features">${features}</section>
  <footer class="footer">
    <p>${idea.name} &copy; ${new Date().getFullYear()} | ${marketing.shortDescription || ''}</p>
  </footer>
</body>
</html>`;
  }
}

module.exports = { MarketingStage };
