/**
 * Express Backend Server
 * Enforces login-only access to the website (`login.html` & `register.html` are the only public pages),
 * serves static frontend assets from `public/`, and mounts SQLite-backed REST API under `/api`.
 */

'use strict';

const express = require('express');
const constants = require('./config/constants');
const { getDb } = require('./database/db');
const { getCurrentAuth } = require('./src/security');
const { toLocalDateTimeStr } = require('./src/helpers');
const { createApiRouter, redirectForRole } = require('./src/routes');

function createApp(db) {
    const app = express();

    app.use(express.json({ limit: '1mb' }));
    app.use(express.urlencoded({ extended: false }));

    // Authentication gate for HTML pages (website accessible only when logged in)
    app.use(async (req, res, next) => {
        try {
            const p = req.path;
            if (p.startsWith('/api/') || p.startsWith('/assets/') || p === '/favicon.ico') {
                return next();
            }

            const auth = await getCurrentAuth(db, req, toLocalDateTimeStr);

            if (p === '/login.html' || p === '/register.html') {
                if (auth) {
                    return res.redirect('/' + redirectForRole(auth.user.role));
                }
                return next();
            }

            if (!auth) {
                return res.redirect('/login.html');
            }

            if (p === '/admin.html' && auth.user.role !== 'admin') {
                return res.redirect('/' + redirectForRole(auth.user.role));
            }
            if (p === '/mechanic.html' && !['mechanic', 'admin'].includes(auth.user.role)) {
                return res.redirect('/' + redirectForRole(auth.user.role));
            }

            return next();
        } catch (err) {
            return next(err);
        }
    });

    // Serve HTML, CSS, and client-side JS from the `public/` folder
    app.use(express.static(constants.PUBLIC_DIR));

    // Mount REST API endpoints
    app.use('/api', createApiRouter(db));

    // Global JSON error handler
    app.use((err, req, res, _next) => {
        const status = err.status || 400;
        res.status(status).json({ ok: false, error: err.message || 'Internal Server Error' });
    });

    return app;
}

async function startServer() {
    const db = await getDb();
    const app = createApp(db);

    const onListen = () => {
        console.log(`AutoPulse Digital Service Station running at http://localhost:${constants.PORT}`);
        console.log(`Also accessible at http://127.0.0.1:${constants.PORT}`);
        console.log(`Static folder: ${constants.PUBLIC_DIR}`);
        console.log(`SQLite database: ${db.sqlitePath}`);
    };

    const server = constants.HOST
        ? app.listen(constants.PORT, constants.HOST, onListen)
        : app.listen(constants.PORT, onListen);

    server.on('error', (err) => {
        if (err && err.code === 'EADDRINUSE') {
            console.error(`Port ${constants.PORT} is already in use — website may already be running at http://localhost:${constants.PORT}`);
            process.exit(1);
        }
        throw err;
    });

    return server;
}

if (require.main === module) {
    startServer().catch((err) => {
        console.error('Failed to start Express server:', err);
        process.exit(1);
    });
}

module.exports = { createApp, startServer };
