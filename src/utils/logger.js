class Logger {
  constructor(verbose = false) {
    this.verbose = verbose;
  }

  banner() {
    console.log(`
 ╦╔╦╗╔═╗╔═╗
 ║ ║║║╠═  ╠═
 ╩╚╩╝╚═╝╚═╝
 AI Development Pipeline v1.0.0
    `);
  }

  stage(number, name, description) {
    console.log(`\n${'━'.repeat(50)}`);
    console.log(`  Stage ${number}: ${name}`);
    console.log(`  ${description}`);
    console.log('━'.repeat(50));
  }

  info(msg) { console.log(`  ℹ ${msg}`); }
  success(msg) { console.log(`  ✓ ${msg}`); }
  warn(msg) { console.log(`  ⚠ ${msg}`); }
  error(msg) { console.error(`  ✗ ${msg}`); }
  debug(msg) { if (this.verbose) console.log(`  … ${msg}`); }

  progress(current, total, label) {
    const pct = Math.round((current / total) * 100);
    const filled = Math.round(pct / 5);
    const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
    process.stdout.write(`\r  [${bar}] ${pct}% ${label}`);
    if (current === total) process.stdout.write('\n');
  }

  artifact(type, path) {
    console.log(`  📦 ${type}: ${path}`);
  }
}

module.exports = { Logger };
