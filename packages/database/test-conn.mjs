import postgres from 'postgres';
const sql = postgres('postgresql://Lenovo@127.0.0.1:65101/education_platform_dev', { max: 1 });
sql`SELECT 1 AS test`.then(r => {
  console.log('Query result:', r);
}).catch(err => {
  console.error('Error:', err.message || err);
}).finally(() => {
  process.exit(0);
});