import os from "node:os";
import path from "node:path";
import { resolveAgentWorkspaceDir } from "../agents/agent-scope.js";
import type { OpenClawConfig } from "../config/config.js";
import { resolveStateDir } from "../config/paths.js";
import {
  POSIX_OPENCLAW_TMP_DIR,
  resolvePreferredOpenClawTmpDir,
} from "../infra/tmp-openclaw-dir.js";

type BuildMediaLocalRootsOptions = {
  preferredTmpDir?: string;
};

let cachedPreferredTmpDir: string | undefined;

function resolveCachedPreferredTmpDir(): string {
  if (!cachedPreferredTmpDir) {
    cachedPreferredTmpDir = resolvePreferredOpenClawTmpDir();
  }
  return cachedPreferredTmpDir;
}

function buildMediaLocalRoots(
  stateDir: string,
  options: BuildMediaLocalRootsOptions = {},
): string[] {
  const resolvedStateDir = path.resolve(stateDir);
  const preferredTmpDir = options.preferredTmpDir ?? resolveCachedPreferredTmpDir();
  const roots = [
    preferredTmpDir,
    path.join(resolvedStateDir, "media"),
    path.join(resolvedStateDir, "agents"),
    path.join(resolvedStateDir, "workspace"),
    path.join(resolvedStateDir, "sandboxes"),
  ];

  // On macOS, os.tmpdir() returns /var/folders/.../T rather than /tmp, and /tmp
  // is a symlink to /private/tmp. assertLocalMediaAllowed resolves symlinks on
  // the file side, but the roots list must also cover OpenClaw-specific subdirs
  // under each temp location so that the prefix check lands correctly.
  // Scoped to OpenClaw-specific subdirs only — adding the entire system temp dir
  // (/private/tmp or os.tmpdir()) would be too broad and allow any OS temp file.
  if (process.platform === "darwin") {
    // Cover files written under the os.tmpdir()-based OpenClaw subdir
    // (e.g. /var/folders/.../T/openclaw or /var/folders/.../T/openclaw-<uid>).
    // preferredTmpDir already holds one of these; add the base "openclaw" prefix
    // so the uid-less and uid-suffixed forms are both reachable via prefix match.
    const sysTmpOpenClaw = path.join(os.tmpdir(), "openclaw");
    if (!roots.includes(sysTmpOpenClaw)) {
      roots.push(sysTmpOpenClaw);
    }
    // Cover files under /private/tmp/openclaw (the realpath of POSIX_OPENCLAW_TMP_DIR).
    // assertLocalMediaAllowed calls fs.realpath() on each root, so this entry
    // also implicitly reaches /tmp/openclaw via symlink resolution.
    if (!roots.includes(POSIX_OPENCLAW_TMP_DIR)) {
      roots.push(POSIX_OPENCLAW_TMP_DIR);
    }
  }

  return roots;
}

export function getDefaultMediaLocalRoots(): readonly string[] {
  return buildMediaLocalRoots(resolveStateDir());
}

export function getAgentScopedMediaLocalRoots(
  cfg: OpenClawConfig,
  agentId?: string,
): readonly string[] {
  const roots = buildMediaLocalRoots(resolveStateDir());
  if (!agentId?.trim()) {
    return roots;
  }
  const workspaceDir = resolveAgentWorkspaceDir(cfg, agentId);
  if (!workspaceDir) {
    return roots;
  }
  const normalizedWorkspaceDir = path.resolve(workspaceDir);
  if (!roots.includes(normalizedWorkspaceDir)) {
    roots.push(normalizedWorkspaceDir);
  }
  return roots;
}
