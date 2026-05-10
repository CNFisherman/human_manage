const sql = require('mssql');
require('dotenv').config();

// 开发模式：true = 完全禁用远程数据库连接
const DEV_MODE = process.env.DEV_MODE === 'true';

if (DEV_MODE) {
  console.log('🔒 开发模式已启用，远程数据库连接已禁用');
  console.log('   如需连接远程数据库，请设置 DEV_MODE=false');
}

const config = {
  server: process.env.DB_SERVER || 'localhost',
  port: parseInt(process.env.DB_PORT || '1433'),
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'phoenix',
  database: process.env.DB_DATABASE || 'master',
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
    enableArithAbort: true,
    requestTimeout: 30000,
    connectionTimeout: 15000,
  },
};

let pool = null;

async function getConnection(dbName) {
  if (DEV_MODE) {
    throw new Error('开发模式下禁用远程数据库连接');
  }
  
  const cfg = { ...config };
  if (dbName) {
    cfg.database = dbName;
  }
  try {
    if (pool && pool.connected) {
      return pool;
    }
    pool = await sql.connect(cfg);
    return pool;
  } catch (err) {
    console.error('数据库连接失败:', err.message);
    pool = null;
    throw err;
  }
}

async function query(sqlStr, params = {}, dbName) {
  const conn = await getConnection(dbName);
  const request = conn.request();
  for (const [key, value] of Object.entries(params)) {
    request.input(key, value);
  }
  return request.query(sqlStr);
}

async function testConnection() {
  try {
    const conn = await getConnection();
    const result = await conn.request().query('SELECT 1 AS test');
    return { success: true, message: '数据库连接成功' };
  } catch (err) {
    return { success: false, message: `数据库连接失败: ${err.message}` };
  }
}

// 获取所有数据库列表
async function getDatabases() {
  const result = await query(
    `SELECT name, database_id, state_desc, recovery_model_desc 
     FROM sys.databases 
     WHERE name NOT IN ('master','tempdb','model','msdb','Resource') 
     ORDER BY name`
  );
  return result.recordset;
}

// 获取指定数据库的所有表
async function getTables(dbName) {
  const result = await query(
    `SELECT t.TABLE_SCHEMA, t.TABLE_NAME, t.TABLE_TYPE 
     FROM [${dbName}].INFORMATION_SCHEMA.TABLES t 
     WHERE t.TABLE_TYPE = 'BASE TABLE'
     ORDER BY t.TABLE_SCHEMA, t.TABLE_NAME`,
    {},
    dbName
  );
  return result.recordset;
}

// 获取指定表的列信息
async function getTableColumns(dbName, schema, tableName) {
  const result = await query(
    `SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE, COLUMN_DEFAULT,
            NUMERIC_PRECISION, NUMERIC_SCALE, DATETIME_PRECISION,
            ORDINAL_POSITION
     FROM [${dbName}].INFORMATION_SCHEMA.COLUMNS 
     WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = @tableName
     ORDER BY ORDINAL_POSITION`,
    { schema, tableName },
    dbName
  );
  return result.recordset;
}

// 获取表的行数
async function getTableRowCount(dbName, schema, tableName) {
  const result = await query(
    `SELECT COUNT(*) AS rowCount FROM [${dbName}].[${schema}].[${tableName}]`,
    {},
    dbName
  );
  return result.recordset[0].rowCount;
}

// 获取表的样本数据
async function getTableSampleData(dbName, schema, tableName, limit = 20) {
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const result = await query(
    `SELECT TOP ${safeLimit} * FROM [${dbName}].[${schema}].[${tableName}]`,
    {},
    dbName
  );
  return result.recordset;
}

// 通用查询 - 分页获取表数据
async function getTableData(dbName, schema, tableName, page = 1, pageSize = 20, filters = {}) {
  const offset = (page - 1) * pageSize;
  
  let whereClause = '';
  const params = {};
  const conditions = [];
  
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) {
      params[`filter_${key}`] = `%${value}%`;
      conditions.push(`[${key}] LIKE @filter_${key}`);
    }
  }
  
  if (conditions.length > 0) {
    whereClause = 'WHERE ' + conditions.join(' AND ');
  }

  // 获取总数
  const countResult = await query(
    `SELECT COUNT(*) AS total FROM [${dbName}].[${schema}].[${tableName}] ${whereClause}`,
    params,
    dbName
  );
  const total = countResult.recordset[0].total;

  // 获取数据
  const dataResult = await query(
    `SELECT * FROM [${dbName}].[${schema}].[${tableName}] ${whereClause}
     ORDER BY (SELECT NULL) OFFSET ${offset} ROWS FETCH NEXT ${pageSize} ROWS ONLY`,
    params,
    dbName
  );

  return {
    data: dataResult.recordset,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

module.exports = {
  sql,
  getConnection,
  query,
  testConnection,
  getDatabases,
  getTables,
  getTableColumns,
  getTableRowCount,
  getTableSampleData,
  getTableData,
};
