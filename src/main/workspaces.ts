import { tr, appTitle } from '../shared/i18n';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { listEnvs, newId } from './store';
import { saveJSON } from './sessions';
import {
  defaultWorkspace,
  reconcileWorkspaces,
  updateWorkspaces,
  validWorkspaceIndex,
  type WorkspaceAction,
  type WorkspaceIndex,
} from '../shared/workspaces';

function load(file: string): WorkspaceIndex | undefined {
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    /* Preserve the invalid file before recovery below. */
  }
  if (validWorkspaceIndex(parsed)) return parsed;
  if (parsed?.version > 1) throw Error(tr('空间目录来自更高版本，请先更新{0}', appTitle()));
  fs.copyFileSync(file, file + '.recovery-' + Date.now(), fs.constants.COPYFILE_EXCL);
  return;
}

// One synchronous transaction: the renderer never sees a library and a partial folder assignment.
export function library(action?: WorkspaceAction) {
  const file = path.join(app.getPath('userData'), 'data', 'workspaces.json');
  const envs = listEnvs();
  const previous = load(file);
  let index = reconcileWorkspaces(
    previous || defaultWorkspace(),
    envs.map((e) => e.id),
  );
  if (action) index = updateWorkspaces(index, action, newId);
  if (!previous || JSON.stringify(previous) !== JSON.stringify(index)) saveJSON(file, index);
  return { index, envs };
}
