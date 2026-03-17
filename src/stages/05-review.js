const path = require('path');
const { claudeFreshReview } = require('../utils/claude.js');
const { writeFile, writeJSON } = require('../utils/fs-helpers.js');

class ReviewStage {
  constructor() {
    this.id = 'review';
    this.order = 5;
    this.name = 'Independent Review';
    this.description = 'Fresh-eyes code review in a separate session';
  }

  async execute(ctx) {
    const { logger, projectDir, idea } = ctx;

    logger.info('Starting independent code review (fresh session)...');

    // This uses claudeFreshReview which creates a brand new session
    // with NO context about the previous code generation.
    // The reviewer sees the code as if encountering it for the first time.
    const reviewPrompt = `You are reviewing a project called "${idea.name}" for the first time.
You have ZERO prior context about this code.

Please perform a thorough code review:

1. First, explore the project structure (ls, read key files)
2. Read every source file
3. Evaluate:
   - Code quality and readability
   - Bug risks and edge cases
   - Security concerns
   - Performance issues
   - Error handling completeness
   - Test coverage adequacy
   - Dependency choices
   - Overall architecture

Respond in EXACTLY this JSON format (no markdown, no code fences):
{
  "overallScore": 7,
  "summary": "Brief overall assessment",
  "strengths": ["strength1", "strength2"],
  "issues": [
    {
      "severity": "critical|major|minor|suggestion",
      "file": "path/to/file.js",
      "line": 42,
      "description": "What's wrong",
      "suggestion": "How to fix it"
    }
  ],
  "securityNotes": ["note1"],
  "performanceNotes": ["note1"],
  "refactorSuggestions": ["suggestion1"]
}

Be honest and critical. Score from 1-10.`;

    const raw = await claudeFreshReview(projectDir, reviewPrompt, {
      allowedTools: ['Read', 'Glob', 'Grep', 'Bash'],
      timeout: 300_000,
    });

    const review = this._parseReview(raw);
    ctx.reviewReport = review;

    // Save review report
    const reportPath = path.join(projectDir, '.idee', 'review-report.json');
    await writeJSON(reportPath, review);
    logger.artifact('Review Report', reportPath);

    // If there are critical issues, auto-fix them
    const criticalIssues = (review.issues || []).filter(i => i.severity === 'critical');
    if (criticalIssues.length > 0) {
      logger.warn(`Found ${criticalIssues.length} critical issues — auto-fixing...`);
      await this._fixCriticalIssues(ctx, criticalIssues);
    }

    logger.info(`Review score: ${review.overallScore}/10`);
    logger.info(`Issues found: ${(review.issues || []).length}`);

    // Generate human-readable review
    const readablePath = path.join(projectDir, '.idee', 'review.md');
    await writeFile(readablePath, this._formatReview(review));
    logger.artifact('Review (readable)', readablePath);

    return review;
  }

  _parseReview(raw) {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        overallScore: 0,
        summary: 'Review could not be parsed',
        strengths: [],
        issues: [],
        raw,
      };
    }
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      return {
        overallScore: 0,
        summary: 'Review JSON parsing failed',
        strengths: [],
        issues: [],
        raw,
      };
    }
  }

  async _fixCriticalIssues(ctx, issues) {
    const { claudeSession } = require('../utils/claude.js');
    const issueList = issues.map(i =>
      `- [${i.file}:${i.line}] ${i.description}\n  Fix: ${i.suggestion}`
    ).join('\n');

    await claudeSession(`Fix these critical issues found during code review:\n\n${issueList}`, {
      cwd: ctx.projectDir,
      allowedTools: ['Read', 'Write', 'Edit', 'Glob', 'Grep'],
      timeout: 300_000,
    });
  }

  _formatReview(review) {
    const lines = [
      `# Code Review Report`,
      ``,
      `**Overall Score: ${review.overallScore}/10**`,
      ``,
      `## Summary`,
      review.summary,
      ``,
      `## Strengths`,
      ...(review.strengths || []).map(s => `- ${s}`),
      ``,
      `## Issues`,
    ];

    for (const issue of (review.issues || [])) {
      lines.push(`### [${issue.severity.toUpperCase()}] ${issue.file}:${issue.line || '?'}`);
      lines.push(issue.description);
      if (issue.suggestion) lines.push(`> **Fix:** ${issue.suggestion}`);
      lines.push('');
    }

    if (review.securityNotes?.length) {
      lines.push('## Security Notes');
      lines.push(...review.securityNotes.map(n => `- ${n}`));
      lines.push('');
    }

    if (review.performanceNotes?.length) {
      lines.push('## Performance Notes');
      lines.push(...review.performanceNotes.map(n => `- ${n}`));
    }

    return lines.join('\n');
  }
}

module.exports = { ReviewStage };
