const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// 静态文件服务 - 生产环境提供前端
const staticPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(staticPath));

// ============ 数据库连接状态 ============

app.get('/api/status', async (req, res) => {
  const result = await db.testConnection();
  res.json(result);
});

// ============ 数据库探查 API ============

// 获取所有用户数据库
app.get('/api/databases', async (req, res) => {
  try {
    const databases = await db.getDatabases();
    res.json({ success: true, data: databases });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取指定数据库的表列表
app.get('/api/databases/:dbName/tables', async (req, res) => {
  try {
    const tables = await db.getTables(req.params.dbName);
    res.json({ success: true, data: tables });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取表结构
app.get('/api/databases/:dbName/tables/:schema/:tableName/columns', async (req, res) => {
  try {
    const columns = await db.getTableColumns(
      req.params.dbName,
      req.params.schema,
      req.params.tableName
    );
    res.json({ success: true, data: columns });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取表行数
app.get('/api/databases/:dbName/tables/:schema/:tableName/count', async (req, res) => {
  try {
    const rowCount = await db.getTableRowCount(
      req.params.dbName,
      req.params.schema,
      req.params.tableName
    );
    res.json({ success: true, data: { rowCount } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取表样本数据
app.get('/api/databases/:dbName/tables/:schema/:tableName/sample', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const data = await db.getTableSampleData(
      req.params.dbName,
      req.params.schema,
      req.params.tableName,
      limit
    );
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 分页查询表数据
app.get('/api/databases/:dbName/tables/:schema/:tableName/data', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 20;
    const filters = req.query.filters ? JSON.parse(req.query.filters) : {};
    const result = await db.getTableData(
      req.params.dbName,
      req.params.schema,
      req.params.tableName,
      page,
      pageSize,
      filters
    );
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ 业务 API ============

// 获取考勤概览统计
app.post('/api/attendance/stats', async (req, res) => {
  try {
    const { dbName, schema, tableName, dateColumn, employeeColumn, startDate, endDate } = req.body;
    
    if (!dbName || !schema || !tableName || !dateColumn) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }

    const params = { startDate, endDate };
    let dateFilter = '';
    if (startDate && endDate) {
      dateFilter = `AND [${dateColumn}] BETWEEN @startDate AND @endDate`;
    } else if (startDate) {
      dateFilter = `AND [${dateColumn}] >= @startDate`;
    } else if (endDate) {
      dateFilter = `AND [${dateColumn}] <= @endDate`;
    }

    // 总记录数
    const totalResult = await db.query(
      `SELECT COUNT(*) AS totalRecords FROM [${dbName}].[${schema}].[${tableName}] WHERE 1=1 ${dateFilter}`,
      params,
      dbName
    );

    // 按日期统计
    let dateStats = [];
    if (dateColumn) {
      const dateStatsResult = await db.query(
        `SELECT CONVERT(VARCHAR(10), [${dateColumn}], 120) AS attendanceDate, 
                COUNT(*) AS recordCount
         FROM [${dbName}].[${schema}].[${tableName}] 
         WHERE 1=1 ${dateFilter}
         GROUP BY CONVERT(VARCHAR(10), [${dateColumn}], 120)
         ORDER BY attendanceDate DESC`,
        params,
        dbName
      );
      dateStats = dateStatsResult.recordset;
    }

    // 按员工统计
    let employeeStats = [];
    if (employeeColumn) {
      const empStatsResult = await db.query(
        `SELECT [${employeeColumn}] AS employeeId, 
                COUNT(*) AS recordCount,
                MIN([${dateColumn}]) AS firstRecord,
                MAX([${dateColumn}]) AS lastRecord
         FROM [${dbName}].[${schema}].[${tableName}] 
         WHERE 1=1 ${dateFilter}
         GROUP BY [${employeeColumn}]
         ORDER BY recordCount DESC`,
        params,
        dbName
      );
      employeeStats = empStatsResult.recordset;
    }

    res.json({
      success: true,
      data: {
        totalRecords: totalResult.recordset[0].totalRecords,
        dateStats,
        employeeStats,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 自定义SQL查询（只读，仅允许SELECT）
app.post('/api/query', async (req, res) => {
  try {
    const { sql: sqlStr, dbName } = req.body;
    
    if (!sqlStr || !sqlStr.trim().toUpperCase().startsWith('SELECT')) {
      return res.status(400).json({ success: false, message: '仅允许SELECT查询' });
    }
    
    // 简单安全检查
    const upper = sqlStr.trim().toUpperCase();
    const forbidden = ['INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'CREATE', 'EXEC', 'EXECUTE', 'TRUNCATE'];
    for (const kw of forbidden) {
      if (upper.includes(kw)) {
        return res.status(400).json({ success: false, message: `禁止使用 ${kw} 操作` });
      }
    }

    const result = await db.query(sqlStr, {}, dbName);
    res.json({ success: true, data: result.recordset, columns: result.recordset.columns });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 前端路由回退
app.get('*', (req, res) => {
  res.sendFile(path.join(staticPath, 'index.html'));
});

// 启动服务
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n=================================`);
  console.log(`  人事考勤管理系统已启动`);
  console.log(`  访问地址: http://localhost:${PORT}`);
  console.log(`=================================\n`);
});
