// Blog comments in one SQLite file (node:sqlite, built into Node 22 and Bun).
// Production: a writable volume at /data in the site container (ops/self-host/compose.yaml).
// Dev: the gitignored .data/ folder of the repo.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const COMMENTS_DB_PATH =
  process.env.NODE_ENV === "production"
    ? "/data/comments.sqlite"
    : path.join(process.cwd(), ".data", "comments.sqlite");

export type Author = { id: number; login: string; name: string | null; avatar: string | null };

export type StoredComment = {
  id: number;
  slug: string;
  parentId: number | null;
  author: Author;
  body: string;
  createdAt: number;
  deleted: boolean;
};

type Row = {
  id: number;
  slug: string;
  parent_id: number | null;
  author_id: number;
  author_login: string;
  author_name: string | null;
  author_avatar: string | null;
  body: string;
  created_at: number;
  deleted_at: number | null;
};

const toComment = (r: Row): StoredComment => ({
  id: r.id,
  slug: r.slug,
  parentId: r.parent_id,
  author: { id: r.author_id, login: r.author_login, name: r.author_name, avatar: r.author_avatar },
  body: r.deleted_at ? "" : r.body,
  createdAt: r.created_at,
  deleted: r.deleted_at !== null,
});

export type CommentStore = ReturnType<typeof openCommentStore>;

// ":memory:" for tests. The folder of a file path must exist and be writable.
export function openCommentStore(file: string) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL,
      parent_id INTEGER REFERENCES comments(id),
      author_id INTEGER NOT NULL,
      author_login TEXT NOT NULL,
      author_name TEXT,
      author_avatar TEXT,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      deleted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS comments_by_slug ON comments (slug, created_at);
  `);
  const listStmt = db.prepare("SELECT * FROM comments WHERE slug = ? ORDER BY created_at, id");
  const getStmt = db.prepare("SELECT * FROM comments WHERE id = ?");
  const addStmt = db.prepare(
    `INSERT INTO comments (slug, parent_id, author_id, author_login, author_name, author_avatar, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  // A deleted comment keeps its row (its replies stay in place) but loses its text.
  const deleteStmt = db.prepare("UPDATE comments SET deleted_at = ?, body = '' WHERE id = ? AND deleted_at IS NULL");

  return {
    list(slug: string): StoredComment[] {
      return (listStmt.all(slug) as Row[]).map(toComment);
    },
    get(id: number): StoredComment | null {
      const row = getStmt.get(id) as Row | undefined;
      return row ? toComment(row) : null;
    },
    add(c: { slug: string; parentId: number | null; author: Author; body: string; now: number }): StoredComment {
      const result = addStmt.run(
        c.slug,
        c.parentId,
        c.author.id,
        c.author.login,
        c.author.name,
        c.author.avatar,
        c.body,
        c.now
      );
      return this.get(Number(result.lastInsertRowid))!;
    },
    remove(id: number, now: number): boolean {
      return Number(deleteStmt.run(now, id).changes) > 0;
    },
    close() {
      db.close();
    },
  };
}
