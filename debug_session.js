import db from './db/sqlite.js';

async function debugSession() {
  await db.init();
  
  console.log('=== Debugging Session Issue ===');
  
  // Check sessions table schema
  const schema = await db.db.all("PRAGMA table_info(sessions)");
  console.log('\nSessions table schema:');
  schema.forEach(col => console.log(`  ${col.name} (${col.type})`));
  
  // Check if there are any sessions
  const sessions = await db.db.all('SELECT * FROM sessions');
  console.log('\nAll sessions in database:');
  sessions.forEach(s => console.log(`  session_id: ${s.session_id}, user_id: ${s.user_id}, expires_at: ${s.expires_at}`));
  
  // Check users table
  const users = await db.db.all('SELECT id, username, is_guest FROM users ORDER BY id DESC LIMIT 5');
  console.log('\nRecent users:');
  users.forEach(u => console.log(`  id: ${u.id}, username: ${u.username}, is_guest: ${u.is_guest}`));
  
  // Test getSession with a specific session ID if available
  if (sessions.length > 0) {
    const testSessionId = sessions[0].session_id;
    console.log(`\nTesting getSession with ID: ${testSessionId}`);
    const session = await db.getSession(testSessionId);
    console.log('Result from getSession:', session);
    
    if (session) {
      console.log('Session found!');
      console.log('Session user_id:', session.user_id);
      console.log('Current timestamp:', new Date().toISOString());
      console.log('Expires at:', session.expires_at);
    } else {
      console.log('Session not found or expired');
    }
  }
  
  await db.db.close();
}

debugSession().catch(console.error);