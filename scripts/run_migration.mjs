// Applies one or more SQL files from migrations/ to the database in .env.local / .env.
// Usage: node scripts/run_migration.mjs 20261214_attachments_uploader.sql [more.sql ...]
// Every migration in this folder is written to be safe to run more than once.
import mysql from 'mysql2/promise';
import { readFile } from 'fs/promises';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
if (!process.env.DB_HOST) dotenv.config({ path: '.env', quiet: true });

const files = process.argv.slice(2);
if (files.length === 0) {
    console.error('Usage: node scripts/run_migration.mjs <file.sql> [more.sql ...]');
    process.exit(1);
}

const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
});

try {
    for (const name of files) {
        const file = name.includes('/') || name.includes('\\') ? name : `migrations/${name}`;
        await connection.query(await readFile(file, 'utf8'));
        console.log(`Applied ${file}`);
    }
} catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
} finally {
    await connection.end();
}
