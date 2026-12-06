'use strict';
/**
 * xfm deploy —— 构建产物部署
 * -------------------------------------------------------------------
 * 零依赖实现两种部署目标（配置在 xfm.config.mjs 的 deploy 字段）：
 *
 *   deploy: { type: 'git', repo: 'git@github.com:user/repo.git',
 *             branch: 'gh-pages', message: '可选提交信息' }
 *   → 把 dist 内容做成一个孤儿提交，强推到远程分支（GitHub Pages 经典玩法）
 *
 *   deploy: { type: 'local', dest: '/var/www/site' }
 *   → 把 dist 同步到本地目录：变化的文件覆盖写入，目标里多余的文件删掉
 *
 * 都支持 --dry-run（只计划不动手）、--no-build（跳过构建直接部署现有 dist）。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

/** a 是否等于 b 或位于 b 内部（统一用相对路径判断，跨平台且忽略大小写差异） */
const within = (base, target) => {
  const r = path.relative(base, target);
  return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r));
};

/** repo 是否是本地路径（SSH / http(s) / scp 风格都算远程） */
const isLocalRepo = (repo) => !repo.includes('://') && !/^[^/\\]+@/.test(repo);

/** dry-run 时跳过构建：帮助里承诺「不做任何改动」，构建也会重写 dist 与缓存 */
const shouldBuild = (args = {}) => !truthyArg(args['no-build']) && !truthyArg(args['dry-run']);

const run = (cmd, args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr || stdout || err.message).trim().split('\n').slice(-5).join('\n');
        const e = new Error(`[xfm] ${cmd} ${args[0]} 失败：\n${tail}`);
        // 保留原文供调用方判断错误类型（例如 git commit 的身份问题 vs hook 失败）
        e.stdout = String(stdout || '');
        e.stderr = String(stderr || '');
        e.exitCode = err.code;
        reject(e);
      } else {
        resolve(String(stdout || ''));
      }
    });
  });

/** git 报「没配 user.name/email」时才用兜底身份重试，别把 hook 失败/磁盘满一起吞掉 */
const IDENTITY_PATTERNS = [
  /author identity unknown/i,
  /committer identity unknown/i,
  /please tell me who you are/i,
  /unable to auto-detect email address/i,
  /empty ident name/i,
  /user\.(name|email)/i,
  /无法自动识别电子邮件地址/,
  /请告诉我你是谁/,
];
const isIdentityError = (e) => {
  const text = `${(e && e.stderr) || ''}\n${(e && e.message) || ''}`;
  return IDENTITY_PATTERNS.some((re) => re.test(text));
};

const nowStamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/* ------------------------------------------------------------------ */
/* 递归复制（部署临时目录用）                                            */
/* ------------------------------------------------------------------ */

async function copyDir(src, dest) {
  await fs.promises.mkdir(dest, { recursive: true });
  for (const e of await fs.promises.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) await copyDir(s, d);
    else await fs.promises.copyFile(s, d);
  }
}

/* ------------------------------------------------------------------ */
/* local：把 src 同步到 dest（覆盖变化 + 删除多余）                      */
/* ------------------------------------------------------------------ */

/** 递归收集 { rel, abs }；rel 一律正斜杠，跨平台可比 */
async function walkFiles(dir, base) {
  base = base || dir;
  const out = [];
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkFiles(abs, base)));
    else out.push({ rel: path.relative(base, abs).replace(/\\/g, '/'), abs });
  }
  return out;
}

const STREAM_THRESHOLD = 1024 * 1024; // 超过 1MB 用流式比对，避免整文件读入内存
const STREAM_CHUNK = 64 * 1024;

/**
 * 分块比对两个文件是否相同（只读固定大小的块，内存占用与文件大小无关）。
 * 任一块不同立即返回，不读完整个文件。
 */
async function streamSame(a, b) {
  const fa = await fs.promises.open(a, 'r');
  const fb = await fs.promises.open(b, 'r');
  try {
    const ba = Buffer.allocUnsafe(STREAM_CHUNK);
    const bb = Buffer.allocUnsafe(STREAM_CHUNK);
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const [ra, rb] = await Promise.all([fa.read(ba, 0, STREAM_CHUNK, null), fb.read(bb, 0, STREAM_CHUNK, null)]);
      if (ra.bytesRead !== rb.bytesRead) return false;
      if (!ra.bytesRead) return true;
      if (!ba.subarray(0, ra.bytesRead).equals(bb.subarray(0, rb.bytesRead))) return false;
    }
  } finally {
    await fa.close();
    await fb.close();
  }
}

async function fileChanged(a, b) {
  const [sa, sb] = await Promise.all([fs.promises.stat(a), fs.promises.stat(b)]);
  if (sa.size !== sb.size) return true;
  // mtime 在复制链路上不可靠，一律比内容；大文件走流式，内存恒定
  if (sa.size > STREAM_THRESHOLD) return !(await streamSame(a, b));
  const [ca, cb] = await Promise.all([fs.promises.readFile(a), fs.promises.readFile(b)]);
  return !ca.equals(cb);
}

/**
 * 同步 src → dest。返回 { copied, updated, deleted, unchanged }（计数）。
 * dryRun 只统计不落盘；keep 为 true 时保留 dest 里多余的文件。
 */
async function syncLocal(src, dest, { dryRun = false, keep = false } = {}) {
  const srcFiles = await walkFiles(src);
  const destFiles = await walkFiles(dest);
  const srcMap = new Map(srcFiles.map((f) => [f.rel, f.abs]));
  const destMap = new Map(destFiles.map((f) => [f.rel, f.abs]));

  let copied = 0, updated = 0, deleted = 0, unchanged = 0;

  for (const [rel, sAbs] of srcMap) {
    const dAbs = path.join(dest, rel);
    if (!destMap.has(rel)) {
      if (!dryRun) {
        await fs.promises.mkdir(path.dirname(dAbs), { recursive: true });
        await fs.promises.copyFile(sAbs, dAbs);
      }
      copied++;
    } else if (await fileChanged(sAbs, dAbs)) {
      if (!dryRun) await fs.promises.copyFile(sAbs, dAbs);
      updated++;
    } else {
      unchanged++;
    }
  }

  if (!keep) {
    for (const [rel, dAbs] of destMap) {
      if (!srcMap.has(rel)) {
        if (!dryRun) await fs.promises.rm(dAbs, { force: true });
        deleted++;
      }
    }
    // 清掉因删除而变空的目录（自底向上，只碰 dest 内部的空目录）
    if (!dryRun && deleted) {
      const dirs = [];
      async function collect(d) {
        for (const e of await fs.promises.readdir(d, { withFileTypes: true })) {
          if (e.isDirectory()) { const sub = path.join(d, e.name); await collect(sub); dirs.push(sub); }
        }
      }
      await collect(dest);
      for (const d of dirs.reverse()) {
        try { await fs.promises.rmdir(d); } catch { /* 非空，保留 */ }
      }
    }
  }

  return { copied, updated, deleted, unchanged };
}

/* ------------------------------------------------------------------ */
/* git：dist → 孤儿提交 → 强推远程分支                                  */
/* ------------------------------------------------------------------ */

/**
 * 把 dist 内容提交到临时仓库并推送到 repo 的 branch。
 * 临时仓库在 .xfm/deploy/，推送后清理。
 */
async function deployGit({ root, dist, repo, branch, message, dryRun = false }) {
  const absTmp = path.resolve(root, '.xfm', 'deploy');

  await fs.promises.rm(absTmp, { recursive: true, force: true });
  await fs.promises.mkdir(absTmp, { recursive: true });

  // 先确认 git 可用，给出比 execFile 原始报错友好得多的提示
  try {
    await run('git', ['--version']);
  } catch {
    throw new Error('[xfm] git 类型部署需要本机安装 git（命令行能直接运行 git 即可）');
  }

  await copyDir(dist, absTmp);

  // 独立历史：目标分支只保留产物，不带站点源码历史
  let initialized = false;
  try {
    await run('git', ['init', '-b', branch], absTmp);
    initialized = true;
  } catch {
    await run('git', ['init'], absTmp); // 老 git 不支持 -b，改用 checkout -b
  }
  if (!initialized) await run('git', ['checkout', '-b', branch], absTmp);

  await run('git', ['add', '-A'], absTmp);

  const msg = message || `xfm deploy ${nowStamp()}`;
  try {
    await run('git', ['commit', '-m', msg], absTmp);
  } catch (e) {
    // 只在「没配 user.name/email」时用兜底身份重试；hook 失败、磁盘满等
    // 其它错误直接抛出，否则会被第二次提交掩盖成更难查的失败。
    if (!isIdentityError(e)) throw e;
    await run('git', ['-c', 'user.name=xfm', '-c', 'user.email=xfm@localhost', 'commit', '-m', msg], absTmp);
  }

  const sha = (await run('git', ['rev-parse', '--short', 'HEAD'], absTmp)).trim();

  if (dryRun) {
    await fs.promises.rm(absTmp, { recursive: true, force: true });
    return { sha, message: msg, pushed: false };
  }

  await run('git', ['remote', 'add', 'origin', repo], absTmp);
  await run('git', ['push', '--force', 'origin', `HEAD:refs/heads/${branch}`], absTmp);
  await fs.promises.rm(absTmp, { recursive: true, force: true });
  return { sha, message: msg, pushed: true };
}

/* ------------------------------------------------------------------ */
/* 并发锁：同一站点同时只能跑一个 deploy                                */
/* ------------------------------------------------------------------ */

const LOCK_FILE = 'deploy.lock';

/**
 * 用独占创建（wx）拿锁。返回 release 函数（幂等）。
 * 进程崩溃会留下陈旧锁：文件里记了 pid，进程已不存在时自动清理。
 */
async function acquireLock(root) {
  const file = path.resolve(root, '.xfm', LOCK_FILE);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const write = async () => {
    const fh = await fs.promises.open(file, 'wx');
    try { await fh.writeFile(String(process.pid)); } finally { await fh.close(); }
  };
  try {
    await write();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let pid = 0;
    try { pid = Number((await fs.promises.readFile(file, 'utf8')).trim()) || 0; } catch { /* 读不到当陈旧锁 */ }
    let alive = false;
    if (pid) {
      try { process.kill(pid, 0); alive = true; } catch { /* ESRCH = 进程已退出 */ }
    }
    if (alive) {
      throw new Error(
        `[xfm] 另一个 deploy 正在运行（PID ${pid}）。\n` +
          '  等它结束再试；若它已异常退出，删除 .xfm/deploy.lock 即可解锁'
      );
    }
    await fs.promises.rm(file, { force: true }); // 陈旧锁
    await write();
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    try { await fs.promises.rm(file, { force: true }); } catch { /* 忽略清理失败 */ }
  };
}

/* ------------------------------------------------------------------ */
/* 入口：校验配置并分发                                                 */
/* ------------------------------------------------------------------ */

/** 校验 deploy 配置，返回规范化后的目标描述；错误一律 [xfm] 前缀给修法 */
function normalizeDeploy(deploy) {
  if (!deploy || typeof deploy !== 'object') {
    throw new Error(
      '[xfm] 没有找到 deploy 配置。在 xfm.config.mjs 里加一段：\n\n' +
        "  deploy: { type: 'git', repo: 'git@github.com:user/repo.git', branch: 'gh-pages' }\n" +
        "  # 或同步到本地目录\n" +
        "  deploy: { type: 'local', dest: '/var/www/site' }"
    );
  }
  const type = deploy.type;
  if (type === 'git') {
    if (!deploy.repo) throw new Error("[xfm] git 部署需要 deploy.repo，例如 'git@github.com:user/repo.git'（HTTPS 也可以）");
    return { type, repo: deploy.repo, branch: deploy.branch || 'gh-pages', message: deploy.message };
  }
  if (type === 'local') {
    if (!deploy.dest) throw new Error("[xfm] local 部署需要 deploy.dest，例如 '/var/www/site'");
    return { type, dest: deploy.dest, keep: !!deploy.keep };
  }
  throw new Error(`[xfm] 未知部署类型：${deploy.type}。可用：git（推远程分支）/ local（同步本地目录）`);
}

/**
 * 执行部署。dist 必须存在（cmdDeploy 会先构建，--no-build 时也可能存在旧产物）。
 * 返回给 CLI 的摘要 { type, target, ...stats }。
 */
async function _runDeployUnlocked({ root, config, args = {} }) {
  const target = normalizeDeploy(config.deploy);
  const outDir = config.outDir || 'dist';
  const dist = path.resolve(root, outDir);

  // outDir 是站点根或 .xfm 缓存目录时，git 部署的 copyDir 会把临时仓库复制进自己，
  // 而且 build 的输出会和源码/缓存混在一起 —— 提前挡住，别等到磁盘被撑满。
  const xfmDir = path.resolve(root, '.xfm');
  if (dist === root || within(dist, xfmDir) || within(xfmDir, dist)) {
    throw new Error(
      `[xfm] outDir 不能是站点根目录或 .xfm 缓存目录（及其上级）：${outDir}\n` +
        '  deploy 需要一个独立的产物目录，默认 dist 即可'
    );
  }

  if (!fs.existsSync(dist) || !fs.readdirSync(dist).length) {
    throw new Error(
      `[xfm] 输出目录为空：${path.relative(root, dist) || dist}\n` +
        '  先跑 xfm build（deploy 默认会先构建；加了 --no-build / --dry-run 就需要已有产物）'
    );
  }

  const dryRun = truthyArg(args['dry-run']);
  const message = args.message ? String(args.message) : undefined;

  if (target.type === 'git') {
    // 本地 repo 指向站点自身（或其内部）时，强推会直接覆盖源码仓库
    if (isLocalRepo(target.repo)) {
      const repoAbs = path.resolve(root, target.repo);
      if (within(root, repoAbs) || within(repoAbs, root)) {
        throw new Error(
          `[xfm] deploy.repo 指向站点自身，强推会覆盖源码仓库：${target.repo}\n` +
            '  部署仓库应与源码仓库分开，或用 --no-build 确认后再操作'
        );
      }
    }
    // main/master/trunk 是常见源码分支：强推会把源码替换成静态产物，必须显式确认
    if (['main', 'master', 'trunk'].includes(String(target.branch).toLowerCase()) && !truthyArg(args.force)) {
      throw new Error(
        `[xfm] 部署分支 ${target.branch} 通常是源码分支，强推会覆盖源码。\n` +
          '  确认要部署到该分支请加 --force；建议改用 gh-pages 之类的专用分支'
      );
    }
    const res = await deployGit({ root, dist, repo: target.repo, branch: target.branch, message, dryRun });
    return { type: 'git', target: `${target.repo}#${target.branch}`, dryRun, ...res };
  }

  // local：syncLocal 会删除 dest 里所有不属于 dist 的文件，目标必须是站点之外的专用目录
  const dest = path.resolve(root, target.dest);
  if (within(dist, dest)) {
    throw new Error(`[xfm] deploy.dest 不能在输出目录内部：${target.dest}`);
  }
  const home = path.resolve(os.homedir());
  const fsRoot = path.parse(dest).root;
  if (
    within(root, dest) || within(dest, root) ||
    dest === fsRoot || dest === home || within(dest, home)
  ) {
    throw new Error(
      `[xfm] deploy.dest 不能指向站点目录、其上下级、系统根目录或用户主目录：${target.dest}\n` +
        '  本地部署会删除目标目录里不属于 dist 的文件，请指向站点之外的专用目录（例如 /var/www/site 或 ../deploy）'
    );
  }
  const res = await syncLocal(dist, dest, { dryRun, keep: target.keep || truthyArg(args.keep) });
  return { type: 'local', target: dest, dryRun, ...res };
}

/** 带并发锁的部署入口：同一站点同时只允许一个 deploy */
async function runDeploy(opts) {
  const release = await acquireLock(opts.root);
  try {
    return await _runDeployUnlocked(opts);
  } finally {
    await release();
  }
}

function truthyArg(v) {
  return v === true || v === 'true' || v === '1' || v === 'yes';
}

module.exports = {
  runDeploy, normalizeDeploy, syncLocal, deployGit, copyDir, walkFiles, fileChanged,
  shouldBuild, within, isLocalRepo, isIdentityError, streamSame, acquireLock, STREAM_THRESHOLD,
};
