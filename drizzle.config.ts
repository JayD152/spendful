import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function resolveDbPath() {
    const configured = process.env.DB_FILE ?? process.env.DB_FILE_NAME;
    if (configured && !configured.includes('://')) {
        return path.resolve(process.cwd(), configured);
    }
    return path.resolve(process.cwd(), 'private/spendful.sqlite');
}

function resolveDbUrl() {
    const configured = process.env.DB_FILE ?? process.env.DB_FILE_NAME;
    if (configured && configured.includes('://')) {
        return configured;
    }
    return pathToFileURL(resolveDbPath()).toString();
}

export default defineConfig({
    out: './drizzle',
    schema: './src/db/schema.ts',
    dialect: 'sqlite',
    dbCredentials: {
        url: resolveDbUrl(),
    },
});
