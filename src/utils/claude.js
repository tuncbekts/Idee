const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const path = require('path');
const fs = require('fs/promises');

const execFileAsync = promisify(execFile);

/**
 * Calls Claude Code CLI with a prompt and returns the response.
 * This is the core integration point — all AI work goes through here.
 */
async function claudeChat(prompt, options = {}) {
  const {
    cwd = process.cwd(),
    systemPrompt = null,
    allowedTools = [],
    timeout = 300_000, // 5 min default
    outputFormat = 'text',
  } = options;

  const args = ['--print'];

  if (systemPrompt) {
    args.push('--system-prompt', systemPrompt);
  }

  for (const tool of allowedTools) {
    args.push('--allowedTools', tool);
  }

  if (outputFormat === 'json') {
    args.push('--output-format', 'json');
  }

  args.push(prompt);

  try {
    const { stdout } = await execFileAsync('claude', args, {
      cwd,
      timeout,
      maxBuffer: 10 * 1024 * 1024, // 10MB
      env: { ...process.env },
    });
    return stdout.trim();
  } catch (err) {
    if (err.killed) {
      throw new Error(`Claude timed out after ${timeout}ms`);
    }
    throw new Error(`Claude error: ${err.message}`);
  }
}

/**
 * Runs Claude Code in interactive session mode for complex multi-step work.
 * Streams output and returns the session result.
 */
async function claudeSession(prompt, options = {}) {
  const {
    cwd = process.cwd(),
    systemPrompt = null,
    allowedTools = [],
    onOutput = null,
    timeout = 600_000, // 10 min for sessions
  } = options;

  const args = ['--print'];

  if (systemPrompt) {
    args.push('--system-prompt', systemPrompt);
  }

  for (const tool of allowedTools) {
    args.push('--allowedTools', tool);
  }

  args.push(prompt);

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      cwd,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Session timed out after ${timeout}ms`));
    }, timeout);

    child.stdout.on('data', (data) => {
      const chunk = data.toString();
      stdout += chunk;
      if (onOutput) onOutput(chunk);
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`Session exited with code ${code}: ${stderr}`));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Creates a fresh Claude session with no prior context.
 * Used for the independent review stage to get an unbiased perspective.
 */
async function claudeFreshReview(projectDir, prompt, options = {}) {
  const systemPrompt = [
    'You are a senior code reviewer examining this project for the first time.',
    'You have NO context about how or why this code was written.',
    'Be critical, thorough, and constructive.',
    'Focus on: bugs, security, performance, readability, and best practices.',
  ].join(' ');

  return claudeSession(prompt, {
    ...options,
    cwd: projectDir,
    systemPrompt,
  });
}

module.exports = { claudeChat, claudeSession, claudeFreshReview };
