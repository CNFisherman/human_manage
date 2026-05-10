const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./db');
const localDb = require('./local_db');

const app = express();
const PORT = process.env.PORT || 3000;

// 开发模式检测：端口3000视为开发模式
const isDev = PORT === 3000;

app.use(cors());
app.use(express.json());

// 静态文件服务 - public目录
const staticPath = path.join(__dirname, 'public');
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

// ============ 跨库汇总 API ============

// 获取两个公司的考勤汇总（按部门分类）
app.post('/api/attendance/summary', async (req, res) => {
  try {
    const { startDate, endDate } = req.body;
    
    if (isDev) {
      // 开发模式：使用本地SQLite数据库
      const result = await localDb.getAttendanceSummary(startDate, endDate);
      return res.json({
        success: true,
        data: {
          companies: [{
            companyName: '本地数据库',
            dbName: 'local',
            ...result
          }],
          totalEmployees: result.totalEmployees,
          totalRecords: result.totalRecords
        }
      });
    }
    
    // 并行查询两个数据库
    const [kqResult, kqJtResult] = await Promise.all([
      getCompanySummary('kq', '西电济变', startDate, endDate),
      getCompanySummary('kq_jt', '济特', startDate, endDate)
    ]);
    
    res.json({
      success: true,
      data: {
        companies: [kqResult, kqJtResult],
        totalEmployees: kqResult.totalEmployees + kqJtResult.totalEmployees,
        totalRecords: kqResult.totalRecords + kqJtResult.totalRecords
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取单个公司的考勤汇总
async function getCompanySummary(dbName, companyName, startDate, endDate) {
  const params = {};
  let dateFilter = '';
  
  if (startDate && endDate) {
    dateFilter = `AND CONVERT(VARCHAR(10), c.CHECKTIME, 120) BETWEEN @startDate AND @endDate`;
    params.startDate = startDate;
    params.endDate = endDate;
  } else if (startDate) {
    dateFilter = `AND CONVERT(VARCHAR(10), c.CHECKTIME, 120) >= @startDate`;
    params.startDate = startDate;
  } else if (endDate) {
    dateFilter = `AND CONVERT(VARCHAR(10), c.CHECKTIME, 120) <= @endDate`;
    params.endDate = endDate;
  }
  
  // 获取隐藏的部门ID和员工ID
  const hiddenDepts = await getHiddenDepartments(dbName);
  const hiddenEmps = await getHiddenEmployees(dbName);
  
  let deptExclude = '';
  let empExclude = '';
  if (hiddenDepts.length > 0) {
    deptExclude = `AND d.DEPTID NOT IN (${hiddenDepts.join(',')})`;
  }
  if (hiddenEmps.length > 0) {
    empExclude = `AND u.USERID NOT IN (${hiddenEmps.join(',')})`;
  }
  
  // 员工总数（排除隐藏的）
  const empResult = await db.query(
    `SELECT COUNT(*) as cnt FROM [${dbName}].[dbo].[USERINFO] u WHERE DefaultDeptID IS NOT NULL ${empExclude}`,
    {},
    dbName
  );
  
  // 考勤记录总数（排除隐藏的）
  const recordResult = await db.query(
    `SELECT COUNT(*) as cnt FROM [${dbName}].[dbo].[CHECKINOUT] c 
     INNER JOIN [${dbName}].[dbo].[USERINFO] u ON c.USERID = u.USERID
     WHERE 1=1 ${dateFilter} ${empExclude}`,
    params,
    dbName
  );
  
  // 按部门统计（排除隐藏的）
  const deptResult = await db.query(
    `SELECT 
       d.DEPTID,
       d.DEPTNAME,
       COUNT(DISTINCT u.USERID) as employeeCount,
       COUNT(c.CHECKTIME) as checkInCount,
       COUNT(DISTINCT CONVERT(VARCHAR(10), c.CHECKTIME, 120)) as workDays
     FROM [${dbName}].[dbo].[DEPARTMENTS] d
     LEFT JOIN [${dbName}].[dbo].[USERINFO] u ON d.DEPTID = u.DefaultDeptID ${empExclude}
     LEFT JOIN [${dbName}].[dbo].[CHECKINOUT] c ON u.USERID = c.USERID ${dateFilter}
     WHERE d.DEPTID > 0 ${deptExclude}
     GROUP BY d.DEPTID, d.DEPTNAME
     HAVING COUNT(DISTINCT u.USERID) > 0
     ORDER BY employeeCount DESC`,
    params,
    dbName
  );
  
  return {
    companyName,
    dbName,
    totalEmployees: empResult.recordset[0].cnt,
    totalRecords: recordResult.recordset[0].cnt,
    departments: deptResult.recordset
  };
}

// ============ 考勤明细查询 API（人事专用）============

// 获取所有部门列表（排除隐藏的部门）
app.get('/api/attendance/departments', async (req, res) => {
  try {
    const { dbName = 'kq' } = req.query;
    
    // 获取隐藏的部门ID
    const hiddenDepts = await getHiddenDepartments(dbName);
    let excludeFilter = '';
    if (hiddenDepts.length > 0) {
      excludeFilter = ` AND DEPTID NOT IN (${hiddenDepts.join(',')})`;
    }
    
    let result;
    
    if (isDev) {
      // 开发模式：使用本地SQLite数据库（已在localDb.getDepartments()中过滤）
      result = await localDb.getDepartments();
    } else {
      // 生产模式：使用远程SQL Server
      result = await db.query(
        `SELECT DEPTID, DEPTNAME, SUPDEPTID 
         FROM [${dbName}].[dbo].[DEPARTMENTS] 
         WHERE DEPTID > 0 AND DEPTNAME NOT LIKE '%离职%'${excludeFilter}
         ORDER BY SUPDEPTID, DEPTID`,
        {},
        dbName
      );
      result = result.recordset;
    }
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取班次列表
app.get('/api/attendance/shifts', async (req, res) => {
  try {
    const { dbName = 'kq' } = req.query;
    
    const result = await db.query(
      `SELECT schClassid, schName, StartTime, EndTime, LateMinutes, EarlyMinutes
       FROM [${dbName}].[dbo].[SCHCLASS] 
       ORDER BY schClassid`,
      {},
      dbName
    );
    
    res.json({ success: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取员工列表（按部门筛选）
app.get('/api/attendance/employees', async (req, res) => {
  try {
    const { dbName = 'kq', deptId } = req.query;
    
    if (isDev) {
      // 开发模式：使用本地SQLite数据库
      const result = await localDb.getEmployees(deptId ? parseInt(deptId) : null);
      return res.json({ success: true, data: result });
    }
    
    let sql = `SELECT USERID, BADGENUMBER, NAME, DEFAULTDEPTID 
               FROM [${dbName}].[dbo].[USERINFO] 
               WHERE 1=1`;
    const params = {};
    
    if (deptId) {
      sql += ` AND DefaultDeptID = @deptId`;
      params.deptId = parseInt(deptId);
    }
    
    sql += ` ORDER BY BADGENUMBER`;
    
    const result = await db.query(sql, params, dbName);
    res.json({ success: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 考勤明细查询（核心API）
app.post('/api/attendance/detail', async (req, res) => {
  try {
    const { 
      dbName = 'kq',
      startDate, 
      endDate, 
      deptId,
      userId,
      userName,
      page = 1, 
      pageSize = 50
    } = req.body;
    
    if (isDev) {
      // 开发模式：使用本地SQLite数据库
      const result = await localDb.getAttendanceDetail(startDate, endDate, deptId, userId, userName, page, pageSize);
      return res.json({
        success: true,
        data: result
      });
    }
    
    // 生产模式：使用远程SQL Server
    const params = {};
    let whereConditions = ['1=1'];
    
    if (startDate) {
      whereConditions.push('CONVERT(VARCHAR(10), c.CHECKTIME, 120) >= @startDate');
      params.startDate = startDate;
    }
    if (endDate) {
      whereConditions.push('CONVERT(VARCHAR(10), c.CHECKTIME, 120) <= @endDate');
      params.endDate = endDate;
    }
    if (deptId) {
      whereConditions.push('u.DefaultDeptID = @deptId');
      params.deptId = parseInt(deptId);
    }
    if (userId) {
      whereConditions.push('u.USERID = @userId');
      params.userId = parseInt(userId);
    }
    if (userName) {
      whereConditions.push('u.NAME LIKE @userName');
      params.userName = `%${userName}%`;
    }
    
    const whereClause = whereConditions.join(' AND ');
    
    const countResult = await db.query(
      `SELECT COUNT(DISTINCT u.USERID) as total
       FROM [${dbName}].[dbo].[USERINFO] u
       INNER JOIN [${dbName}].[dbo].[CHECKINOUT] c ON u.USERID = c.USERID
       WHERE ${whereClause}`,
      params,
      dbName
    );
    
    const total = countResult.recordset[0].total;
    const offset = (parseInt(page) - 1) * parseInt(pageSize);
    
    const detailResult = await db.query(
      `SELECT 
         u.USERID,
         u.BADGENUMBER AS 工号,
         u.NAME AS 姓名,
         d.DEPTNAME AS 部门,
         CONVERT(VARCHAR(10), c.CHECKTIME, 120) AS 打卡日期,
         MIN(CONVERT(VARCHAR(8), c.CHECKTIME, 108)) AS 上班打卡,
         MAX(CONVERT(VARCHAR(8), c.CHECKTIME, 108)) AS 下班打卡,
         COUNT(*) AS 打卡次数
       FROM [${dbName}].[dbo].[USERINFO] u
       INNER JOIN [${dbName}].[dbo].[CHECKINOUT] c ON u.USERID = c.USERID
       LEFT JOIN [${dbName}].[dbo].[DEPARTMENTS] d ON u.DefaultDeptID = d.DEPTID
       WHERE ${whereClause}
       GROUP BY u.USERID, u.BADGENUMBER, u.NAME, d.DEPTNAME, CONVERT(VARCHAR(10), c.CHECKTIME, 120)
       ORDER BY 打卡日期 DESC, u.BADGENUMBER
       OFFSET ${offset} ROWS FETCH NEXT ${parseInt(pageSize)} ROWS ONLY`,
      params,
      dbName
    );
    
    res.json({
      success: true,
      data: {
        records: detailResult.recordset,
        total,
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        totalPages: Math.ceil(total / parseInt(pageSize))
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 个人考勤汇总
app.post('/api/attendance/employee-detail', async (req, res) => {
  try {
    const { dbName = 'kq', userId, startDate, endDate } = req.body;
    
    if (!userId) {
      return res.status(400).json({ success: false, message: '缺少员工ID' });
    }
    
    const params = { userId: parseInt(userId) };
    let dateFilter = '';
    
    if (startDate) {
      dateFilter += ' AND CONVERT(VARCHAR(10), c.CHECKTIME, 120) >= @startDate';
      params.startDate = startDate;
    }
    if (endDate) {
      dateFilter += ' AND CONVERT(VARCHAR(10), c.CHECKTIME, 120) <= @endDate';
      params.endDate = endDate;
    }
    
    const empResult = await db.query(
      `SELECT u.USERID, u.BADGENUMBER, u.NAME, d.DEPTNAME
       FROM [${dbName}].[dbo].[USERINFO] u
       LEFT JOIN [${dbName}].[dbo].[DEPARTMENTS] d ON u.DefaultDeptID = d.DEPTID
       WHERE u.USERID = @userId`,
      { userId },
      dbName
    );
    
    if (empResult.recordset.length === 0) {
      return res.status(404).json({ success: false, message: '员工不存在' });
    }
    
    const dailyResult = await db.query(
      `SELECT 
         CONVERT(VARCHAR(10), c.CHECKTIME, 120) AS 日期,
         MIN(CASE WHEN DATEPART(HOUR, c.CHECKTIME) < 12 THEN CONVERT(VARCHAR(8), c.CHECKTIME, 108) END) AS 上班打卡,
         MAX(CASE WHEN DATEPART(HOUR, c.CHECKTIME) >= 12 THEN CONVERT(VARCHAR(8), c.CHECKTIME, 108) END) AS 下班打卡,
         COUNT(*) AS 打卡次数
       FROM [${dbName}].[dbo].[CHECKINOUT] c
       WHERE c.USERID = @userId ${dateFilter}
       GROUP BY CONVERT(VARCHAR(10), c.CHECKTIME, 120)
       ORDER BY 日期 DESC`,
      params,
      dbName
    );
    
    res.json({
      success: true,
      data: {
        employee: empResult.recordset[0],
        dailySummary: dailyResult.recordset
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 考勤数据导出
app.post('/api/attendance/export', async (req, res) => {
  try {
    const { dbName = 'kq', startDate, endDate, deptId, userId, userName } = req.body;
    
    const params = {};
    let whereConditions = ['1=1'];
    
    if (startDate) {
      whereConditions.push('CONVERT(VARCHAR(10), c.CHECKTIME, 120) >= @startDate');
      params.startDate = startDate;
    }
    if (endDate) {
      whereConditions.push('CONVERT(VARCHAR(10), c.CHECKTIME, 120) <= @endDate');
      params.endDate = endDate;
    }
    if (deptId) {
      whereConditions.push('u.DefaultDeptID = @deptId');
      params.deptId = parseInt(deptId);
    }
    if (userId) {
      whereConditions.push('u.USERID = @userId');
      params.userId = parseInt(userId);
    }
    if (userName) {
      whereConditions.push('u.NAME LIKE @userName');
      params.userName = `%${userName}%`;
    }
    
    const whereClause = whereConditions.join(' AND ');
    console.log('>>> 新版考勤查询已加载 <<<');
    
    const result = await db.query(
      `SELECT TOP 10000
         u.BADGENUMBER AS 工号,
         u.NAME AS 姓名,
         d.DEPTNAME AS 部门,
         CONVERT(VARCHAR(10), c.CHECKTIME, 120) AS 打卡日期,
         MIN(CASE WHEN DATEPART(HOUR, c.CHECKTIME) < 12 THEN CONVERT(VARCHAR(8), c.CHECKTIME, 108) END) AS 上班打卡,
         MAX(CASE WHEN DATEPART(HOUR, c.CHECKTIME) >= 12 THEN CONVERT(VARCHAR(8), c.CHECKTIME, 108) END) AS 下班打卡,
         COUNT(*) AS 打卡次数,
         u.USERID
       FROM [${dbName}].[dbo].[USERINFO] u
       INNER JOIN [${dbName}].[dbo].[CHECKINOUT] c ON u.USERID = c.USERID
       LEFT JOIN [${dbName}].[dbo].[DEPARTMENTS] d ON u.DefaultDeptID = d.DEPTID
       WHERE ${whereClause}
       GROUP BY u.BADGENUMBER, u.NAME, d.DEPTNAME, CONVERT(VARCHAR(10), c.CHECKTIME, 120), u.USERID
       ORDER BY 打卡日期 DESC, u.BADGENUMBER`,
      params,
      dbName
    );
    
    const records = result.recordset;
    res.json({
      success: true,
      data: {
        records: records,
        total: records.length
      },
      count: records.length,
      exportTime: new Date().toLocaleString('zh-CN')
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ 分类管理 API (本地 SQLite) =============

// 获取部门分类列表
app.get('/api/dept-categories', async (req, res) => {
  try {
    const categories = await localDb.getDeptCategories();
    res.json({ success: true, data: categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 添加部门分类
app.post('/api/dept-categories', async (req, res) => {
  try {
    const { name, color, sortOrder } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: '分类名称不能为空' });
    }
    const result = await localDb.addDeptCategory(name, color, sortOrder);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 更新部门分类
app.put('/api/dept-categories/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, color, sortOrder } = req.body;
    await localDb.updateDeptCategory(id, name, color, sortOrder);
    res.json({ success: true, message: '更新成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 删除部门分类
app.delete('/api/dept-categories/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await localDb.deleteDeptCategory(id);
    res.json({ success: true, message: '删除成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 设置部门的分类
app.post('/api/dept-category/set', async (req, res) => {
  try {
    const { deptId, categoryId } = req.body;
    await localDb.setDeptCategory(deptId, categoryId);
    res.json({ success: true, message: '设置成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取部门列表（带分类信息）
app.get('/api/departments-with-category', async (req, res) => {
  try {
    const departments = await localDb.getDepartments();
    const categories = await localDb.getDeptCategories();
    const classificationList = await localDb.getClassificationList('department');
    
    // 构建分类映射
    const catMap = {};
    categories.forEach(c => catMap[c.id] = c);
    
    // 为每个部门添加分类信息
    const deptMap = {};
    classificationList.forEach(c => {
      if (c.type === 'department') {
        const match = c.remark && c.remark.match(/cat:(\d+):/);
        deptMap[c.target_id] = {
          categoryId: match ? parseInt(match[1]) : 0,
          categoryName: match && catMap[parseInt(match[1])] ? catMap[parseInt(match[1])].name : '',
          categoryColor: match && catMap[parseInt(match[1])] ? catMap[parseInt(match[1])].color : ''
        };
      }
    });
    
    const result = departments.map(d => ({
      ...d,
      categoryId: deptMap[d.DEPTID]?.categoryId || 0,
      categoryName: deptMap[d.DEPTID]?.categoryName || '未分类',
      categoryColor: deptMap[d.DEPTID]?.categoryColor || '#999'
    }));
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ 分类管理 API (本地 SQLite) =============
// 获取分类配置列表
app.get('/api/classification/list', async (req, res) => {
  try {
    const { type } = req.query;
    
    const data = await localDb.getClassificationList(type);
    
    res.json({
      success: true,
      data
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取带分类状态的员工列表（包含部门信息，用于显示控制模块）
app.get('/api/employees-with-classification', async (req, res) => {
  try {
    const employees = await localDb.getEmployees();
    const classificationList = await localDb.getClassificationList('employee');
    const departments = await localDb.getDepartments();
    
    // 构建部门映射
    const deptMap = {};
    departments.forEach(d => deptMap[d.DEPTID] = d.DEPTNAME);
    
    // 构建分类映射
    const classMap = {};
    classificationList.forEach(c => {
      classMap[c.target_id] = c;
    });
    
    // 合并数据
    const result = employees.map(emp => ({
      target_id: emp.USERID,
      target_name: emp.NAME,
      remark: emp.BADGENUMBER,
      DEFAULTDEPTID: emp.DEFAULTDEPTID,
      deptName: deptMap[emp.DEFAULTDEPTID] || '未知部门',
      is_hidden: classMap[emp.USERID]?.is_hidden || false
    }));
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取所有员工（带部门名称，用于添加员工弹窗）
app.get('/api/employees', async (req, res) => {
  try {
    const employees = await localDb.getEmployees();
    const departments = await localDb.getDepartments();
    
    // 构建部门映射
    const deptMap = {};
    departments.forEach(d => deptMap[d.DEPTID] = d.DEPTNAME);
    
    const result = employees.map(emp => ({
      USERID: emp.USERID,
      BADGENUMBER: emp.BADGENUMBER,
      NAME: emp.NAME,
      DEFAULTDEPTID: emp.DEFAULTDEPTID,
      deptName: deptMap[emp.DEFAULTDEPTID] || '未知部门'
    }));
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 更新分类配置（显示/隐藏）
app.post('/api/classification/update', async (req, res) => {
  try {
    const { type, targetId, targetName, isHidden, remark } = req.body;
    
    await localDb.updateClassification(type, targetId, targetName || '', isHidden, remark || '');
    
    res.json({ success: true, message: '更新成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 同步部门到配置表（从本地数据库读取）
app.post('/api/classification/sync-departments', async (req, res) => {
  try {
    const departments = await localDb.getDepartments();
    
    for (const dept of departments) {
      await localDb.updateClassification('department', dept.DEPTID, dept.DEPTNAME, false, '');
    }
    
    res.json({ success: true, message: '部门同步成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 同步员工到配置表（从本地数据库读取）
app.post('/api/classification/sync-employees', async (req, res) => {
  try {
    const employees = await localDb.getEmployees();
    
    for (const emp of employees) {
      await localDb.updateClassification('employee', emp.USERID, emp.NAME, false, emp.BADGENUMBER);
    }
    
    res.json({ success: true, message: '员工同步成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ 部门人员分配 API =============
// 获取部门的员工列表（支持自定义分配）
app.get('/api/dept-employees-managed', async (req, res) => {
  try {
    const { deptId } = req.query;
    
    if (!deptId) {
      return res.status(400).json({ success: false, message: '缺少部门ID' });
    }
    
    const employees = await localDb.getDeptEmployees(parseInt(deptId));
    res.json({ success: true, data: employees });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 添加员工到部门
app.post('/api/dept-employee/add', async (req, res) => {
  try {
    const { deptId, userId } = req.body;
    
    if (!deptId || !userId) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    await localDb.addDeptEmployee(deptId, userId);
    res.json({ success: true, message: '添加成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 从部门移除员工
app.post('/api/dept-employee/remove', async (req, res) => {
  try {
    const { deptId, userId } = req.body;
    
    if (!deptId || !userId) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    await localDb.removeDeptEmployee(deptId, userId);
    res.json({ success: true, message: '移除成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 清空部门的自定义员工列表
app.post('/api/dept-employee/clear', async (req, res) => {
  try {
    const { deptId } = req.body;
    
    if (!deptId) {
      return res.status(400).json({ success: false, message: '缺少部门ID' });
    }
    
    await localDb.clearDeptEmployees(deptId);
    res.json({ success: true, message: '已恢复到原始部门数据' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取员工所属部门
app.get('/api/employee-departments', async (req, res) => {
  try {
    const { userId } = req.query;
    
    if (!userId) {
      return res.status(400).json({ success: false, message: '缺少员工ID' });
    }
    
    const departments = await localDb.getEmployeeDepartments(parseInt(userId));
    res.json({ success: true, data: departments });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 初始化所有部门人员分配（基于原始部门）
app.post('/api/dept-employee/init', async (req, res) => {
  try {
    await localDb.initDeptEmployeeMapping();
    res.json({ success: true, message: '初始化成功' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============ 员工排班 API (本地 SQLite) =============

// 获取部门下的员工列表（使用部门人员分配表）
app.get('/api/dept-employees', async (req, res) => {
  try {
    const { deptId } = req.query;
    
    if (!deptId) {
      return res.status(400).json({ success: false, message: '缺少部门ID' });
    }
    
    const employees = await localDb.getDeptEmployees(parseInt(deptId));
    res.json({ success: true, data: employees });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取所有可用员工（按部门分组）
app.get('/api/all-employees', async (req, res) => {
  try {
    const departments = await localDb.getDepartments();
    const employees = await localDb.getEmployees();
    
    // 按部门分组
    const grouped = {};
    departments.forEach(d => {
      grouped[d.DEPTID] = {
        DEPTID: d.DEPTID,
        DEPTNAME: d.DEPTNAME,
        employees: []
      };
    });
    
    employees.forEach(e => {
      if (grouped[e.DEFAULTDEPTID]) {
        grouped[e.DEFAULTDEPTID].employees.push(e);
      }
    });
    
    // 转换为数组
    const result = Object.values(grouped).filter(g => g.employees.length > 0);
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取员工排班数据（按部门和日期范围）
app.get('/api/employee-schedule', async (req, res) => {
  try {
    const { deptId, startDate, endDate } = req.query;
    
    if (!deptId || !startDate || !endDate) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    const data = await localDb.getDeptEmployeeShiftSchedule(parseInt(deptId), startDate, endDate);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 设置单个员工单日排班
app.post('/api/employee-shift', async (req, res) => {
  try {
    const { userId, scheduleDate, categoryId } = req.body;
    
    if (!userId || !scheduleDate) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    const result = await localDb.setEmployeeShift(userId, scheduleDate, categoryId || 0);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 批量设置员工排班（多个员工多天）
app.post('/api/employee-shift/batch', async (req, res) => {
  try {
    const { schedules } = req.body;
    
    if (!schedules || !Array.isArray(schedules) || schedules.length === 0) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    let successCount = 0;
    for (const schedule of schedules) {
      const { userId, scheduleDate, categoryId } = schedule;
      if (userId && scheduleDate) {
        const result = await localDb.setEmployeeShift(userId, scheduleDate, categoryId || 0);
        if (result.success) successCount++;
      }
    }
    
    res.json({ success: true, count: successCount });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 复制上周排班到本周
app.post('/api/employee-shift/copy-week', async (req, res) => {
  try {
    const { deptId, fromWeekStart, toWeekStart } = req.body;
    
    if (!deptId || !fromWeekStart || !toWeekStart) {
      return res.status(400).json({ success: false, message: '缺少必要参数' });
    }
    
    // 获取上周排班
    const employees = await localDb.getEmployees(parseInt(deptId));
    const fromDates = [];
    const toDates = [];
    
    for (let i = 0; i < 7; i++) {
      const from = new Date(fromWeekStart);
      from.setDate(from.getDate() + i);
      fromDates.push(from.toISOString().split('T')[0]);
      
      const to = new Date(toWeekStart);
      to.setDate(to.getDate() + i);
      toDates.push(to.toISOString().split('T')[0]);
    }
    
    // 获取上周排班数据
    const schedules = await localDb.getEmployeeShiftSchedule(null, fromWeekStart, fromDates[6]);
    const scheduleMap = {};
    schedules.forEach(s => {
      scheduleMap[`${s.user_id}_${s.schedule_date}`] = s.category_id;
    });
    
    // 批量复制到本周
    let copyCount = 0;
    for (const emp of employees) {
      for (let i = 0; i < 7; i++) {
        const fromKey = `${emp.USERID}_${fromDates[i]}`;
        const toDate = toDates[i];
        const categoryId = scheduleMap[fromKey];
        
        if (categoryId && categoryId > 0) {
          await localDb.setEmployeeShift(emp.USERID, toDate, categoryId);
          copyCount++;
        }
      }
    }
    
    res.json({ success: true, message: `已复制 ${copyCount} 条排班记录` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取隐藏的部门ID列表（从本地数据库读取）
async function getHiddenDepartments(dbName) {
  try {
    return await localDb.getHiddenDepartments();
  } catch (err) {
    console.error('获取隐藏部门失败:', err.message);
    return [];
  }
}

// 获取隐藏的员工ID列表（从本地数据库读取）
async function getHiddenEmployees(dbName) {
  try {
    return await localDb.getHiddenEmployees();
  } catch (err) {
    console.error('获取隐藏员工失败:', err.message);
    return [];
  }
}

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
