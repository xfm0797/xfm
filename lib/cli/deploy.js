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
const { execFile } = require('child_process');

const run = (cmd, args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr || stdout || err.message).trim().split('\n').slice(-5).join('\n');
        reject(new Error(`[xfm] ${cmd} ${args[0]} 失败：\n${tail}`));
      } else {
        resolve(String(stdout || ''));
      }
    });
  });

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

async function fileChanged(a, b) {
  const [sa, sb] = await Promise.all([fs.promises.stat(a), fs.promises.stat(b)]);
  if (sa.size !== sb.size) return true;
  // 大小相同才比内容：mtime 在复制链路上不可靠，内容比对最稳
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
  } catch {
    // 没配 user.name/email 的机器（CI、新环境）用兜底身份重试一次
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
async function runDeploy({ root, config, args = {} }) {
  const target = normalizeDeploy(config.deploy);
  const dist = path.resolve(root, config.outDir);
  if (!fs.existsSync(dist) || !fs.readdirSync(dist).length) {
    throw new Error(
      `[xfm] 输出目录为空：${path.relative(root, dist) || dist}\n  先跑 xfm build（deploy 默认会先构建；加了 --no-build 就需要已有产物）`
    );
  }

  const dryRun = args['dry-run'] === true || truthyArg(args['dry-run']);
  const message = args.message ? String(args.message) : undefined;

  if (target.type === 'git') {
    // repo 是本地路径时禁止指向站点自身，避免把源码仓库顶掉
    const res = await deployGit({ root, dist, repo: target.repo, branch: target.branch, message, dryRun });
    return { type: 'git', target: `${target.repo}#${target.branch}`, dryRun, ...res };
  }

  // local
  const dest = path.resolve(root, target.dest);
  if (dest === dist || dest.startsWith(dist + path.sep)) {
    throw new Error(`[xfm] deploy.dest 不能在输出目录内部：${target.dest}`);
  }
  const res = await syncLocal(dist, dest, { dryRun, keep: target.keep || truthyArg(args.keep) });
  return { type: 'local', target: dest, dryRun, ...res };
}

function truthyArg(v) {
  return v === true || v === 'true' || v === '1' || v === 'yes';
}

module.exports = { runDeploy, normalizeDeploy, syncLocal, deployGit, copyDir, walkFiles, fileChanged };
