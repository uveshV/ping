import { open } from 'sqlite';
import sqlite3 from 'sqlite3';

async function checkSchema() {
  const db = await open({
    filename: './users.db',
    driver: sqlite3.Database,
  });

  try {
    // List all tables
    const tables = await db.all("SELECT name FROM sqlite_master WHERE type='table'");
    console.log('All tables in database:');
    tables.forEach(t => console.log(`  - ${t.name}`));

    // Check each table
    for (const table of tables) {
      console.log(`\n=== ${table.name} table ===`);
      try {
        const schema = await db.all(`PRAGMA table_info(${table.name})`);
        if (schema.length === 0) {
          console.log('  (empty or not a table)');
        } else {
          schema.forEach(col => {
            console.log(`  ${col.name} (${col.type})`);
          });
        }
      } catch (err) {
        console.log(`  Error: ${err.message}`);
      }
    }

  } catch (error) {
    console.error('Error checking schema:', error);
  } finally {
    await db.close();
  }
}

checkSchema().catch(console.error);