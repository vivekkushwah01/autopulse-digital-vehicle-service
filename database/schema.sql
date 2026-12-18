-- SQLite Schema for Digital Vehicle Service Station & Queue Tracker (Node.js Backend)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL DEFAULT ''
);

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
);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER DEFAULT NULL,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    is_vip INTEGER NOT NULL DEFAULT 0,
    address TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    plate_number TEXT NOT NULL UNIQUE,
    vehicle_type TEXT NOT NULL DEFAULT 'Hatchback / Sedan',
    make_model TEXT NOT NULL,
    model_year INTEGER DEFAULT NULL,
    color TEXT DEFAULT '',
    odometer_km INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_catalog (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Washing', 'Servicing', 'Repairs', 'Diagnostics')),
    description TEXT DEFAULT '',
    vehicle_type TEXT NOT NULL DEFAULT 'All',
    base_price REAL NOT NULL DEFAULT 0,
    est_minutes INTEGER NOT NULL DEFAULT 30,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL UNIQUE,
    part_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    unit_price REAL NOT NULL DEFAULT 0,
    stock_qty INTEGER NOT NULL DEFAULT 0,
    min_threshold INTEGER NOT NULL DEFAULT 5,
    unit_label TEXT NOT NULL DEFAULT 'pcs',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_ref TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL,
    vehicle_id INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    preferred_date TEXT NOT NULL,
    time_slot TEXT NOT NULL,
    notes TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'checked_in', 'cancelled')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (service_id) REFERENCES service_catalog(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS service_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_number TEXT NOT NULL,
    token_date TEXT NOT NULL,
    daily_seq INTEGER NOT NULL,
    queue_category TEXT NOT NULL CHECK (queue_category IN ('Washing', 'Servicing', 'Repairs', 'Diagnostics')),
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'vip', 'emergency')),
    customer_id INTEGER NOT NULL,
    vehicle_id INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    appointment_id INTEGER DEFAULT NULL,
    assigned_mechanic_id INTEGER DEFAULT NULL,
    reason_for_visit TEXT DEFAULT '',
    issues_reported TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in-progress', 'completed', 'cancelled')),
    pickup_ready INTEGER NOT NULL DEFAULT 0,
    picked_up INTEGER NOT NULL DEFAULT 0,
    est_minutes INTEGER NOT NULL DEFAULT 30,
    mechanic_notes TEXT DEFAULT '',
    tasks_json TEXT NOT NULL DEFAULT '[]',
    checked_in_at TEXT NOT NULL,
    started_at TEXT DEFAULT NULL,
    completed_at TEXT DEFAULT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (service_id) REFERENCES service_catalog(id) ON DELETE RESTRICT,
    FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL,
    FOREIGN KEY (assigned_mechanic_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS job_card_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER NOT NULL,
    part_id INTEGER NOT NULL,
    part_name TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    total_price REAL NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    FOREIGN KEY (visit_id) REFERENCES service_visits(id) ON DELETE CASCADE,
    FOREIGN KEY (part_id) REFERENCES inventory_parts(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    visit_id INTEGER NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL,
    labor_amount REAL NOT NULL DEFAULT 0,
    parts_amount REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    taxable_amount REAL NOT NULL DEFAULT 0,
    cgst_amount REAL NOT NULL DEFAULT 0,
    sgst_amount REAL NOT NULL DEFAULT 0,
    gst_rate REAL NOT NULL DEFAULT 18.0,
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
    payment_method TEXT DEFAULT 'Pending' CHECK (payment_method IN ('UPI', 'Cash', 'Card', 'Pending')),
    payment_ref TEXT DEFAULT '',
    issued_at TEXT NOT NULL,
    paid_at TEXT DEFAULT NULL,
    FOREIGN KEY (visit_id) REFERENCES service_visits(id) ON DELETE CASCADE,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    visit_id INTEGER DEFAULT NULL,
    channel TEXT NOT NULL CHECK (channel IN ('sms', 'whatsapp', 'email')),
    recipient TEXT NOT NULL,
    subject TEXT DEFAULT '',
    message TEXT NOT NULL,
    dispatch_status TEXT NOT NULL DEFAULT 'pending' CHECK (dispatch_status IN ('sent', 'failed', 'pending')),
    gateway_response TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (visit_id) REFERENCES service_visits(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS customer_queries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    vehicle_id INTEGER DEFAULT NULL,
    visit_id INTEGER DEFAULT NULL,
    category TEXT NOT NULL DEFAULT 'General Question',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in-review', 'resolved')),
    reply_text TEXT DEFAULT '',
    replied_by_user_id INTEGER DEFAULT NULL,
    replied_by_name TEXT DEFAULT '',
    replied_by_role TEXT DEFAULT '',
    replied_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
    FOREIGN KEY (visit_id) REFERENCES service_visits(id) ON DELETE SET NULL,
    FOREIGN KEY (replied_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
