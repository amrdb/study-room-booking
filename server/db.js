'use strict';
const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');
const { hashPassword } = require('./auth');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student','admin')),
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  building TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  features TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  start_hour INTEGER NOT NULL,
  end_hour INTEGER NOT NULL,
  attendees INTEGER NOT NULL CHECK (attendees > 0),
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (end_hour > start_hour)
);
CREATE INDEX IF NOT EXISTS idx_bookings_room_date ON bookings(room_id, date);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
`;

const ROOMS = [
  ['Quiet Pod A', 'Library', 2, 'Quiet, power outlets'],
  ['Quiet Pod B', 'Library', 2, 'Quiet, power outlets'],
  ['Group Room 1', 'Library', 6, 'Whiteboard, power outlets'],
  ['Group Room 2', 'Library', 8, 'Whiteboard, TV screen'],
  ['Project Lab', 'Engineering', 10, 'Projector, whiteboard'],
  ['Seminar Room', 'Engineering', 16, 'Projector, microphone'],
];

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

// Demo data only. No password lives in the repository: use SEED_PASSWORD, or one is generated and printed once.
function seed(db, password = process.env.SEED_PASSWORD) {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c === 0) {
    let pw = password;
    if (!pw) {
      pw = require('node:crypto').randomBytes(9).toString('base64url');
      console.log(`\nFirst start: demo users admin, student1, student2 created with password: ${pw}\n(Set SEED_PASSWORD to choose your own. This is shown only once.)\n`);
    }
    const ins = db.prepare('INSERT INTO users (username, full_name, role, password_hash) VALUES (?,?,?,?)');
    ins.run('admin', 'Library Admin', 'admin', hashPassword(pw));
    ins.run('student1', 'Student One', 'student', hashPassword(pw));
    ins.run('student2', 'Student Two', 'student', hashPassword(pw));
  }
  if (db.prepare('SELECT COUNT(*) c FROM rooms').get().c === 0) {
    const ins = db.prepare('INSERT INTO rooms (name, building, capacity, features) VALUES (?,?,?,?)');
    for (const r of ROOMS) ins.run(...r);
  }
}

module.exports = { open, seed };
