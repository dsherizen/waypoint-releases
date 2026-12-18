/**
 * Persistence for items, sub-items, and work sessions.
 *
 * Plain SQL primitives only; the rules that combine them (one Now item, the
 * left-off note on switching, Waiting stopping the clock) live in
 * `actions/checklist.ts`. There are no transactions: the SQL plugin cannot hold
 * one across calls (see `@shared/data/sql`), so every multi-step action is
 * ordered so that a partial run still leaves a consistent board.
 */

import {
  asInteger,
  asNullableText,
  asText,
  fromSqlBoolean,
  toSqlBoolean,
  type SqlDatabase,
} from '@shared/data/sql';
import {
  isItemStatus,
  type ChecklistSnapshot,
  type Item,
  type ItemStatus,
  type SubItem,
  type WorkSession,
} from '../domain/types';

type Row = Record<string, unknown>;

function toItem(row: Row): Item {
  const status = row['status'];
  return {
    id: asText(row['id']),
    title: asText(row['title']),
    notes: asText(row['notes']),
    status: isItemStatus(status) ? status : 'open',
    waitingOn: asText(row['waiting_on']),
    leftOff: asText(row['left_off']),
    checkAt: asNullableText(row['check_at']),
    later: fromSqlBoolean(row['later']),
    position: asInteger(row['position']),
    createdAt: asText(row['created_at']),
    updatedAt: asText(row['updated_at']),
    completedAt: asNullableText(row['completed_at']),
  };
}

function toSubItem(row: Row): SubItem {
  return {
    id: asText(row['id']),
    itemId: asText(row['item_id']),
    title: asText(row['title']),
    done: fromSqlBoolean(row['done']),
    position: asInteger(row['position']),
    createdAt: asText(row['created_at']),
  };
}

function toSession(row: Row): WorkSession {
  return {
    id: asText(row['id']),
    itemId: asText(row['item_id']),
    startedAt: asText(row['started_at']),
    endedAt: asNullableText(row['ended_at']),
    blockEndsAt: asNullableText(row['block_ends_at']),
  };
}

export interface ItemPatch {
  title?: string;
  notes?: string;
  status?: ItemStatus;
  waitingOn?: string;
  leftOff?: string;
  checkAt?: string | null;
  later?: boolean;
  position?: number;
  completedAt?: string | null;
}

const ITEM_COLUMNS: Record<keyof ItemPatch, string> = {
  title: 'title',
  notes: 'notes',
  status: 'status',
  waitingOn: 'waiting_on',
  leftOff: 'left_off',
  checkAt: 'check_at',
  later: 'later',
  position: 'position',
  completedAt: 'completed_at',
};

export interface ChecklistRepository {
  loadSnapshot(): Promise<ChecklistSnapshot>;
  getItem(id: string): Promise<Item | null>;
  nextItemPosition(): Promise<number>;
  insertItem(item: Item): Promise<void>;
  updateItem(id: string, patch: ItemPatch, updatedAt: string): Promise<void>;
  setItemPositions(positions: ReadonlyArray<{ id: string; position: number }>): Promise<void>;
  deleteItem(id: string): Promise<void>;
  deleteDoneItems(): Promise<number>;

  nextSubItemPosition(itemId: string): Promise<number>;
  insertSubItem(sub: SubItem): Promise<void>;
  updateSubItem(id: string, patch: { title?: string; done?: boolean }): Promise<void>;
  deleteSubItem(id: string): Promise<void>;

  runningSession(): Promise<WorkSession | null>;
  insertSession(session: WorkSession): Promise<void>;
  endSession(id: string, endedAt: string): Promise<void>;
  setBlockEnd(id: string, blockEndsAt: string | null): Promise<void>;
}

export function createChecklistRepository(db: SqlDatabase): ChecklistRepository {
  return {
    async loadSnapshot() {
      const [items, subItems, sessions] = await Promise.all([
        db.select<Row>('SELECT * FROM items ORDER BY position, created_at'),
        db.select<Row>('SELECT * FROM sub_items ORDER BY item_id, position, created_at'),
        db.select<Row>('SELECT * FROM work_sessions ORDER BY started_at'),
      ]);
      return {
        items: items.map(toItem),
        subItems: subItems.map(toSubItem),
        sessions: sessions.map(toSession),
      };
    },

    async getItem(id) {
      const rows = await db.select<Row>('SELECT * FROM items WHERE id = ?', [id]);
      return rows[0] === undefined ? null : toItem(rows[0]);
    },

    async nextItemPosition() {
      const rows = await db.select<Row>('SELECT MAX(position) AS top FROM items');
      const top = rows[0]?.['top'];
      return top === null || top === undefined ? 0 : asInteger(top) + 1;
    },

    async insertItem(item) {
      await db.execute(
        `INSERT INTO items (id, title, notes, status, waiting_on, left_off, check_at, later,
           position, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.title,
          item.notes,
          item.status,
          item.waitingOn,
          item.leftOff,
          item.checkAt,
          toSqlBoolean(item.later),
          item.position,
          item.createdAt,
          item.updatedAt,
          item.completedAt,
        ],
      );
    },

    async updateItem(id, patch, updatedAt) {
      const sets: string[] = [];
      const values: Array<string | number | null> = [];
      for (const key of Object.keys(ITEM_COLUMNS) as Array<keyof ItemPatch>) {
        const value = patch[key];
        if (value === undefined) continue;
        sets.push(`${ITEM_COLUMNS[key]} = ?`);
        values.push(typeof value === 'boolean' ? toSqlBoolean(value) : value);
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      values.push(updatedAt, id);
      await db.execute(`UPDATE items SET ${sets.join(', ')} WHERE id = ?`, values);
    },

    async setItemPositions(positions) {
      for (const { id, position } of positions) {
        await db.execute('UPDATE items SET position = ? WHERE id = ?', [position, id]);
      }
    },

    async deleteItem(id) {
      // Children first, so a partial run never leaves an orphan.
      await db.execute('DELETE FROM sub_items WHERE item_id = ?', [id]);
      await db.execute('DELETE FROM work_sessions WHERE item_id = ?', [id]);
      await db.execute('DELETE FROM items WHERE id = ?', [id]);
    },

    async deleteDoneItems() {
      const done = "SELECT id FROM items WHERE status = 'done'";
      await db.execute(`DELETE FROM sub_items WHERE item_id IN (${done})`);
      await db.execute(`DELETE FROM work_sessions WHERE item_id IN (${done})`);
      const result = await db.execute("DELETE FROM items WHERE status = 'done'");
      return result.rowsAffected;
    },

    async nextSubItemPosition(itemId) {
      const rows = await db.select<Row>(
        'SELECT MAX(position) AS top FROM sub_items WHERE item_id = ?',
        [itemId],
      );
      const top = rows[0]?.['top'];
      return top === null || top === undefined ? 0 : asInteger(top) + 1;
    },

    async insertSubItem(sub) {
      await db.execute(
        `INSERT INTO sub_items (id, item_id, title, done, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sub.id, sub.itemId, sub.title, toSqlBoolean(sub.done), sub.position, sub.createdAt],
      );
    },

    async updateSubItem(id, patch) {
      if (patch.title !== undefined) {
        await db.execute('UPDATE sub_items SET title = ? WHERE id = ?', [patch.title, id]);
      }
      if (patch.done !== undefined) {
        await db.execute('UPDATE sub_items SET done = ? WHERE id = ?', [
          toSqlBoolean(patch.done),
          id,
        ]);
      }
    },

    async deleteSubItem(id) {
      await db.execute('DELETE FROM sub_items WHERE id = ?', [id]);
    },

    async runningSession() {
      const rows = await db.select<Row>(
        'SELECT * FROM work_sessions WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
      );
      return rows[0] === undefined ? null : toSession(rows[0]);
    },

    async insertSession(session) {
      await db.execute(
        `INSERT INTO work_sessions (id, item_id, started_at, ended_at, block_ends_at)
         VALUES (?, ?, ?, ?, ?)`,
        [session.id, session.itemId, session.startedAt, session.endedAt, session.blockEndsAt],
      );
    },

    async endSession(id, endedAt) {
      await db.execute('UPDATE work_sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL', [
        endedAt,
        id,
      ]);
    },

    async setBlockEnd(id, blockEndsAt) {
      await db.execute('UPDATE work_sessions SET block_ends_at = ? WHERE id = ?', [
        blockEndsAt,
        id,
      ]);
    },
  };
}
