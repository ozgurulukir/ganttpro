import { t } from './i18n/index.js';

/**
 * Collect all descendant task IDs of `tid` (including `tid` itself).
 * Returns { ids: Set, items: tasks[] }.
 */
export function collectSubtree(tid, tasks) {
  const byParent = new Map();
  for (const t of tasks) {
    const list = byParent.get(t.parent);
    if (list) list.push(t);
    else byParent.set(t.parent, [t]);
  }
  const ids = new Set();
  function walk(id) {
    ids.add(id);
    const children = byParent.get(id);
    if (children) {
      for (const c of children) {
        walk(c.id);
      }
    }
  }
  walk(tid);
  return { ids, items: tasks.filter(t => ids.has(t.id)) };
}

/**
 * Make a task a child of its previous sibling.
 * deps: { taskById, getTaskDepth, pushHistory, scheduleTasks, recalcProjEnd, render, showStatus }
 */
export function indentTask(id, tasks, deps) {
  const { taskById, getTaskDepth, pushHistory, scheduleTasks, recalcProjEnd, render, showStatus } =
    deps;
  const task = tasks.find(t => t.id === id);
  if (!task) {
    showStatus(t('modal.indentNoPrev'));
    return;
  }
  const myIdx = tasks.findIndex(t => t.id === id);
  let prevSibling = null;
  for (let i = myIdx - 1; i >= 0; i--) {
    if (tasks[i].parent === task.parent) {
      prevSibling = tasks[i];
      break;
    }
  }
  if (!prevSibling) {
    showStatus(t('modal.indentNoPrev'));
    return;
  }
  if (getTaskDepth(prevSibling.id) + 1 >= 5) {
    showStatus(t('modal.indentLimit'));
    return;
  }
  pushHistory();
  task.parent = prevSibling.id;
  scheduleTasks();
  recalcProjEnd();
  render();
}

/**
 * Move a task and its subtree up one level.
 * deps: { taskById, pushHistory, scheduleTasks, recalcProjEnd, render, showStatus }
 */
export function outdentTask(id, tasks, deps) {
  const { taskById, pushHistory, scheduleTasks, recalcProjEnd, render, showStatus } = deps;
  const task = taskById(id);
  if (!task) {
    showStatus(t('modal.outdentLimit'));
    return;
  }
  if (task.parent === null) {
    showStatus(t('modal.outdentLimit'));
    return;
  }
  const parent = taskById(task.parent);
  if (!parent || parent.parent === null) {
    showStatus(t('modal.outdentLimit'));
    return;
  }

  pushHistory();

  // Collect task + all its descendants (preserve order)
  const { ids: subtreeIds, items: subtree } = collectSubtree(id, tasks);

  // Remove subtree from main array
  const _remaining = tasks.filter(t => !subtreeIds.has(t.id));
  tasks.length = 0;
  tasks.push(..._remaining);

  // Find insertion point: after last descendant of parent in remaining tasks.
  // Build a Set of all descendants of `parent` first, then a single linear scan.
  const parentDescendants = new Set();
  const byParent = new Map();
  for (const c of tasks) {
    const list = byParent.get(c.parent);
    if (list) list.push(c);
    else byParent.set(c.parent, [c]);
  }
  const stack = [parent.id];
  while (stack.length) {
    const pid = stack.pop();
    const children = byParent.get(pid);
    if (children) {
      for (const c of children) {
        parentDescendants.add(c.id);
        stack.push(c.id);
      }
    }
  }
  const parentIdx = tasks.findIndex(t => t.id === parent.id);
  let insertIdx = parentIdx;
  for (let i = parentIdx + 1; i < tasks.length; i++) {
    if (parentDescendants.has(tasks[i].id)) insertIdx = i;
  }

  // Update parent and reinsert after parent's subtree
  task.parent = parent.parent;
  tasks.splice(insertIdx + 1, 0, ...subtree);

  scheduleTasks();
  recalcProjEnd();
  render();
}

/**
 * Drag-and-drop reorder of a task.
 * deps: { taskById, isDescendant, pushHistory, scheduleTasks, recalcProjEnd, render }
 */
export function reorderTask(srcId, targetId, insertBefore, tasks, deps) {
  const {
    taskById,
    isDescendant,
    getTaskDepth,
    pushHistory,
    scheduleTasks,
    recalcProjEnd,
    render
  } = deps;
  const src = taskById(srcId);
  const target = taskById(targetId);
  if (!src || !target) return;
  if (isDescendant(srcId, targetId)) return; // prevent cycle

  // New parent: dropping on a group row → child of that group
  //             dropping on task/milestone → sibling of target
  const newParent = target.type === 'group' && !insertBefore ? target.id : target.parent;
  if (newParent !== null && newParent !== undefined) {
    // Enforce max depth (5 levels) consistent with indentTask: include the
    // height of src's own subtree so descendants don't exceed the limit either.
    const subtree = collectSubtree(srcId, tasks).items;
    let subtreeHeight = 0;
    for (const item of subtree) {
      let depth = 0;
      let cur = item;
      const seen = new Set();
      while (cur && cur.id !== srcId && !seen.has(cur.id)) {
        seen.add(cur.id);
        depth++;
        cur = taskById(cur.parent);
      }
      if (cur && cur.id === srcId) subtreeHeight = Math.max(subtreeHeight, depth);
    }
    if (getTaskDepth(newParent) + 1 + subtreeHeight >= 5) return;
  }

  pushHistory();
  src.parent = newParent;

  // Reorder in tasks array
  const srcIdx = tasks.indexOf(src);
  tasks.splice(srcIdx, 1);
  const targetIdx = tasks.indexOf(target);
  tasks.splice(insertBefore ? targetIdx : targetIdx + 1, 0, src);

  scheduleTasks();
  recalcProjEnd();
  render();
}
