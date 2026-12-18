/**
 * SQLite3 Database Module (connects to database/database.sqlite)
 * Creates tables (including `users`) if they do not exist, seeds demo records,
 * and exposes Promise-based CRUD + serialized transaction helpers.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3');
const constants = require('../config/constants');
const { buildSeedRecords } = require('./seedData');
const { toLocalDateTimeStr } = require('../src/helpers');

const TABLE_COLUMNS = {
    users: ['id', 'username', 'password_hash', 'full_name', 'role', 'phone', 'email', 'specialty', 'availability', 'is_active', 'created_at'],
    sessions: ['token', 'user_id', 'expires_at', 'created_at'],
    customers: ['id', 'user_id', 'full_name', 'phone', 'email', 'is_vip', 'address', 'created_at'],
    vehicles: ['id', 'customer_id', 'plate_number', 'vehicle_type', 'make_model', 'model_year', 'color', 'odometer_km', 'created_at'],
    service_catalog: ['id', 'name', 'category', 'description', 'vehicle_type', 'base_price', 'est_minutes', 'is_active', 'created_at'],
    inventory_parts: ['id', 'sku', 'part_name', 'category', 'unit_price', 'stock_qty', 'min_threshold', 'unit_label', 'updated_at'],
    appointments: ['id', 'booking_ref', 'customer_id', 'vehicle_id', 'service_id', 'preferred_date', 'time_slot', 'notes', 'status', 'created_at'],
    service_visits: ['id', 'token_number', 'token_date', 'daily_seq', 'queue_category', 'priority', 'customer_id', 'vehicle_id', 'service_id', 'appointment_id', 'assigned_mechanic_id', 'reason_for_visit', 'issues_reported', 'status', 'pickup_ready', 'picked_up', 'est_minutes', 'mechanic_notes', 'tasks_json', 'checked_in_at', 'started_at', 'completed_at'],
    job_card_parts: ['id', 'visit_id', 'part_id', 'part_name', 'qty', 'unit_price', 'total_price', 'added_at'],
    invoices: ['id', 'invoice_number', 'visit_id', 'customer_id', 'labor_amount', 'parts_amount', 'discount_amount', 'taxable_amount', 'cgst_amount', 'sgst_amount', 'gst_rate', 'total_amount', 'paid_amount', 'payment_status', 'payment_method', 'payment_ref', 'issued_at', 'paid_at'],
    notifications: ['id', 'customer_id', 'visit_id', 'channel', 'recipient', 'subject', 'message', 'dispatch_status', 'gateway_response', 'created_at'],
    customer_queries: ['id', 'customer_id', 'user_id', 'vehicle_id', 'visit_id', 'category', 'subject', 'message', 'status', 'reply_text', 'replied_by_user_id', 'replied_by_name', 'replied_by_role', 'replied_at', 'created_at'],
};

function assertTable(table) {
    if (!Object.prototype.hasOwnProperty.call(TABLE_COLUMNS, table)) {
        throw new Error(`Invalid database table: ${table}`);
    }
    return TABLE_COLUMNS[table];
}

class SqliteDatabase {
    constructor(sqlitePath, schemaPath) {
        const dir = path.dirname(sqlitePath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

        this.driver = 'sqlite3';
        this.sqlitePath = sqlitePath;
        this.schemaPath = schemaPath;
        this._txChain = Promise.resolve();
        this._inTx = false;
        this._db = null;
        this._initPromise = null;
    }

    init() {
        if (this._initPromise) return this._initPromise;
        this._initPromise = this._connectAndInit();
        return this._initPromise;
    }

    async _connectAndInit() {
        await new Promise((resolve, reject) => {
            this._db = new sqlite3.Database(this.sqlitePath, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });

        await this.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
        await this.createUsersTable();
        await this.createAllTables();
        await this.seedDefaultsAndDemo();
    }

    /**
     * Explicitly creates the `users` table if it does not already exist.
     */
    async createUsersTable() {
        await this.run(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                full_name TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'mechanic', 'user')),
                phone TEXT DEFAULT '',
                email TEXT DEFAULT '',
                specialty TEXT DEFAULT 'All',
                availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'busy', 'off-duty')),
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            )
        `);
    }

    async createAllTables() {
        const schemaSql = fs.readFileSync(this.schemaPath, 'utf8');
        await this.exec(schemaSql);
    }

    async seedDefaultsAndDemo() {
        for (const [k, v] of Object.entries(constants.DEFAULT_SETTINGS)) {
            await this.run('INSERT OR IGNORE INTO settings (setting_key, setting_value) VALUES (?, ?)', [k, String(v)]);
        }

        const countRow = await this.get('SELECT COUNT(*) AS cnt FROM users');
        if (!countRow || Number(countRow.cnt) === 0) {
            const seed = buildSeedRecords();
            await this.withTransaction(async () => {
                for (const [table, rows] of Object.entries(seed)) {
                    for (const row of rows) {
                        await this.tableInsert(table, row, { preserveId: true });
                    }
                }
            });
        }
    }

    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            this._db.run(sql, params, function (err) {
                if (err) reject(err);
                else resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    get(sql, params = []) {
        return new Promise((resolve, reject) => {
            this._db.get(sql, params, (err, row) => {
                if (err) reject(err);
                else resolve(row || null);
            });
        });
    }

    all(sql, params = []) {
        return new Promise((resolve, reject) => {
            this._db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    }

    exec(sql) {
        return new Promise((resolve, reject) => {
            this._db.exec(sql, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    }

    close() {
        if (!this._db) return Promise.resolve();
        return new Promise((resolve, reject) => {
            this._db.close((err) => {
                this._db = null;
                if (err) reject(err);
                else resolve();
            });
        });
    }

    async tableAll(table) {
        assertTable(table);
        return this.all(`SELECT * FROM ${table}`);
    }

    async tableGet(table, id) {
        assertTable(table);
        return this.get(`SELECT * FROM ${table} WHERE id = ? LIMIT 1`, [Number(id)]);
    }

    async tableFindOne(table, whereObj) {
        const cols = assertTable(table);
        const keys = Object.keys(whereObj).filter((k) => cols.includes(k));
        if (keys.length === 0) return null;
        const clause = keys.map((k) => `${k} = ?`).join(' AND ');
        const vals = keys.map((k) => whereObj[k]);
        return this.get(`SELECT * FROM ${table} WHERE ${clause} LIMIT 1`, vals);
    }

    async tableInsert(table, data, { preserveId = false } = {}) {
        const cols = assertTable(table);
        const payload = { ...data };
        if (cols.includes('created_at') && !payload.created_at) {
            payload.created_at = toLocalDateTimeStr();
        }
        const insertKeys = Object.keys(payload).filter((k) => cols.includes(k) && (preserveId || k !== 'id'));
        const placeholders = insertKeys.map(() => '?').join(', ');
        const values = insertKeys.map((k) => (payload[k] === undefined ? null : payload[k]));

        const res = await this.run(`INSERT INTO ${table} (${insertKeys.join(', ')}) VALUES (${placeholders})`, values);
        if (cols.includes('id')) {
            const insertedId = preserveId && payload.id ? payload.id : Number(res.lastID);
            return this.tableGet(table, insertedId);
        }
        return { ...payload };
    }

    async tableUpdate(table, id, patch) {
        const cols = assertTable(table);
        const keys = Object.keys(patch).filter((k) => cols.includes(k) && k !== 'id');
        if (keys.length === 0) return this.tableGet(table, id);
        const setSql = keys.map((k) => `${k} = ?`).join(', ');
        const values = keys.map((k) => (patch[k] === undefined ? null : patch[k]));
        await this.run(`UPDATE ${table} SET ${setSql} WHERE id = ?`, [...values, Number(id)]);
        return this.tableGet(table, id);
    }

    async tableDelete(table, id) {
        assertTable(table);
        const res = await this.run(`DELETE FROM ${table} WHERE id = ?`, [Number(id)]);
        return Number(res.changes) > 0;
    }

    async sessionGet(token) {
        return this.get('SELECT * FROM sessions WHERE token = ? LIMIT 1', [String(token)]);
    }

    async sessionSet(token, userId, expiresAt) {
        const nowStr = toLocalDateTimeStr();
        await this.run(
            'INSERT OR REPLACE INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
            [String(token), Number(userId), String(expiresAt), nowStr]
        );
    }

    async sessionDelete(token) {
        await this.run('DELETE FROM sessions WHERE token = ?', [String(token)]);
    }

    async getAllSettings() {
        const out = { ...constants.DEFAULT_SETTINGS };
        const rows = await this.all('SELECT setting_key, setting_value FROM settings');
        for (const r of rows) {
            out[r.setting_key] = r.setting_value;
        }
        return out;
    }

    async getSetting(key, fallback = '') {
        const all = await this.getAllSettings();
        return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : fallback;
    }

    async saveSettings(pairs) {
        await this.withTransaction(async () => {
            for (const [k, v] of Object.entries(pairs)) {
                await this.run(
                    'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value',
                    [String(k), String(v)]
                );
            }
        });
    }

    /**
     * Serializes transactions on the single sqlite3 connection to prevent overlapping BEGIN/COMMIT.
     */
    withTransaction(fn) {
        if (this._inTx) {
            return Promise.resolve().then(fn);
        }
        const runTx = async () => {
            this._inTx = true;
            await this.run('BEGIN IMMEDIATE');
            try {
                const result = await fn();
                await this.run('COMMIT');
                this._inTx = false;
                return result;
            } catch (err) {
                try {
                    await this.run('ROLLBACK');
                } catch {
                    // ignore rollback failure
                }
                this._inTx = false;
                throw err;
            }
        };

        const chained = this._txChain.then(runTx, runTx);
        this._txChain = chained.catch(() => {});
        return chained;
    }
}

let singletonDb = null;

async function createDatabase(options = {}) {
    const sqlitePath = options.sqlitePath || constants.DB_SQLITE_PATH;
    const schemaPath = options.schemaPath || constants.SCHEMA_PATH;
    const db = new SqliteDatabase(sqlitePath, schemaPath);
    await db.init();
    return db;
}

async function getDb() {
    if (!singletonDb) {
        singletonDb = await createDatabase();
    }
    return singletonDb;
}

module.exports = { getDb, createDatabase, SqliteDatabase };
