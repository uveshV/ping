import { open } from 'sqlite';
import sqlite3 from 'sqlite3';

async function migrate() {
  const db = await open({
    filename: './users.db',
    driver: sqlite3.Database,
  });

  try {
    console.log('Starting database migration...');
    
    // Check current users table schema
    const usersCols = await db.all("PRAGMA table_info(users)");
    const hasEmail = usersCols.some(c => c.name === 'email');
    const hasGuestId = usersCols.some(c => c.name === 'guest_id');
    
    if (!hasEmail || !hasGuestId) {
      console.log('Current users table has incorrect schema. Dropping and recreating...');
      
      // Drop dependent tables first (due to foreign keys)
      await db.exec('DROP TABLE IF EXISTS messages');
      await db.exec('DROP TABLE IF EXISTS chat_sessions');
      await db.exec('DROP TABLE IF EXISTS sessions');
      await db.exec('DROP TABLE IF EXISTS profiles');
      await db.exec('DROP TABLE IF EXISTS feedback');
      await db.exec('DROP TABLE IF EXISTS users');
      
      console.log('All tables dropped. Recreating with correct schema...');
      
      // Recreate tables with correct schema
      await db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE,
          username TEXT NOT NULL,
          password_hash TEXT,
          google_id TEXT UNIQUE,
          is_guest BOOLEAN DEFAULT 0,
          guest_id TEXT UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE profiles (
          user_id INTEGER PRIMARY KEY,
          bio TEXT,
          interests TEXT,
          avatar_url TEXT,
          online_status BOOLEAN DEFAULT 0,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE chat_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user1_id INTEGER NOT NULL,
          user2_id INTEGER NOT NULL,
          started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          ended_at DATETIME,
          chat_type TEXT DEFAULT 'text',
          FOREIGN KEY (user1_id) REFERENCES users(id),
          FOREIGN KEY (user2_id) REFERENCES users(id)
        );

        CREATE TABLE messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER NOT NULL,
          sender_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE,
          FOREIGN KEY (sender_id) REFERENCES users(id)
        );

        CREATE TABLE sessions (
          session_id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          expires_at DATETIME NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          feedback TEXT NOT NULL,
          user_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id)
        );
      `);
      
      console.log('Database schema recreated successfully.');
    } else {
      console.log('Database schema is already correct.');
    }
    
  } catch (error) {
    console.error('Migration error:', error);
  } finally {
    await db.close();
  }
}

migrate().catch(console.error);