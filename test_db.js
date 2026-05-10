const mssql = require('mssql');

async function test() {
  try {
    const pool = await mssql.connect({
      server: '10.194.1.5',
      port: 1433,
      user: 'sa',
      password: 'phoenix',
      database: 'kq_jt',
      options: { encrypt: false, trustServerCertificate: true }
    });
    
    const result = await pool.request().query(
      "SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME"
    );
    
    console.log('kq_jt 数据库表列表:');
    result.recordset.forEach(t => console.log(`  ${t.TABLE_SCHEMA}.${t.TABLE_NAME}`));
    
    // 检查USERINFO是否存在
    const userinfoCheck = await pool.request().query("SELECT COUNT(*) as cnt FROM USERINFO");
    console.log('\nUSERINFO记录数:', userinfoCheck.recordset[0].cnt);
    
    await pool.close();
  } catch (e) {
    console.error('Error:', e.message);
  }
}

test();
