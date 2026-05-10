const initSqlJs = require('sql.js');
const fs = require('fs');

const LOCAL_DB_PATH = './local_classification.db';
let db = null;
let SQL = null;

// 初始化数据库
async function initDb() {
  if (db) return db;
  
  SQL = await initSqlJs();
  
  if (fs.existsSync(LOCAL_DB_PATH)) {
    const buffer = fs.readFileSync(LOCAL_DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
  
  // 确保表结构完整
  createTables();
  
  return db;
}

// 创建表结构
function createTables() {
  // 分类设置表
  db.run(`
    CREATE TABLE IF NOT EXISTS ClassificationSettings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      target_name TEXT NOT NULL,
      target_code TEXT,
      is_hidden INTEGER DEFAULT 0,
      remark TEXT,
      create_time TEXT DEFAULT (datetime('now', 'localtime')),
      update_time TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(type, target_id)
    )
  `);
  
  // 部门表
  db.run(`
    CREATE TABLE IF NOT EXISTS DEPARTMENTS (
      DEPTID INTEGER PRIMARY KEY,
      DEPTNAME TEXT,
      SUPDEPTID INTEGER DEFAULT 0
    )
  `);
  
  // 员工表（简化版）
  db.run(`
    CREATE TABLE IF NOT EXISTS USERINFO (
      USERID INTEGER PRIMARY KEY,
      BADGENUMBER TEXT,
      NAME TEXT,
      DEFAULTDEPTID INTEGER
    )
  `);
  
  // 部门分类表（用于班次分类）
  db.run(`
    CREATE TABLE IF NOT EXISTS DeptCategories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color TEXT DEFAULT '#2196F3',
      sort_order INTEGER DEFAULT 0,
      create_time TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `);

  // 考勤记录表（简化版）
  db.run(`
    CREATE TABLE IF NOT EXISTS CHECKINOUT (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      USERID INTEGER,
      CHECKTIME TEXT
    )
  `);
  
  // 员工排班表（按人员维度排班）
  db.run(`
    CREATE TABLE IF NOT EXISTS EmployeeShiftSchedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      schedule_date TEXT NOT NULL,
      category_id INTEGER DEFAULT 0,
      create_time TEXT DEFAULT (datetime('now', 'localtime')),
      update_time TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(user_id, schedule_date)
    )
  `);
  
  // 部门人员分配表（用于自定义部门-人员对应关系）
  db.run(`
    CREATE TABLE IF NOT EXISTS DeptEmployeeMapping (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dept_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      create_time TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(dept_id, user_id)
    )
  `);
  
  // 创建索引
  db.run('CREATE INDEX IF NOT EXISTS idx_userinfo_dept ON USERINFO(DEFAULTDEPTID)');
  db.run('CREATE INDEX IF NOT EXISTS idx_checkinout_userid ON CHECKINOUT(USERID)');
  db.run('CREATE INDEX IF NOT EXISTS idx_classification_type ON ClassificationSettings(type, is_hidden)');
  db.run('CREATE INDEX IF NOT EXISTS idx_emp_shift_userid ON EmployeeShiftSchedule(user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_emp_shift_date ON EmployeeShiftSchedule(schedule_date)');
  db.run('CREATE INDEX IF NOT EXISTS idx_dept_emp_dept ON DeptEmployeeMapping(dept_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_dept_emp_user ON DeptEmployeeMapping(user_id)');
}

// 保存数据库
function saveDb() {
  if (!db) return;
  try {
    const data = db.export();
    fs.writeFileSync(LOCAL_DB_PATH, new Buffer(data));
  } catch (e) {
    console.error('保存数据库失败:', e.message);
  }
}

// 关闭数据库
function closeDb() {
  if (db) {
    saveDb();
    db.close();
    db = null;
  }
}

// ============ 分类设置操作 ============

// 获取分类设置列表
async function getClassificationList(type) {
  await initDb();
  let sql = 'SELECT * FROM ClassificationSettings WHERE 1=1';
  
  if (type) {
    sql += ` AND type = '${type}'`;
  }
  sql += ' ORDER BY type, target_name';
  
  const result = db.exec(sql);
  if (!result[0]) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// 获取隐藏的部门ID
async function getHiddenDepartments() {
  await initDb();
  const result = db.exec('SELECT target_id FROM ClassificationSettings WHERE type = "department" AND is_hidden = 1');
  if (!result[0]) return [];
  return result[0].values.map(row => row[0]);
}

// 获取隐藏的员工ID
async function getHiddenEmployees() {
  await initDb();
  const result = db.exec('SELECT target_id FROM ClassificationSettings WHERE type = "employee" AND is_hidden = 1');
  if (!result[0]) return [];
  return result[0].values.map(row => row[0]);
}

// 更新分类设置
async function updateClassification(type, targetId, targetName, isHidden, remark) {
  await initDb();
  
  // 检查是否存在
  const check = db.exec(`SELECT id FROM ClassificationSettings WHERE type = '${type}' AND target_id = ${targetId}`);
  
  if (check[0] && check[0].values.length > 0) {
    // 更新
    db.run(`UPDATE ClassificationSettings SET is_hidden = ${isHidden ? 1 : 0}, remark = '${(remark || '').replace(/'/g, "''")}', update_time = datetime('now', 'localtime') WHERE type = '${type}' AND target_id = ${targetId}`);
  } else {
    // 新增
    db.run(`INSERT INTO ClassificationSettings (type, target_id, target_name, target_code, is_hidden, remark) VALUES ('${type}', ${targetId}, '${(targetName || '').replace(/'/g, "''")}', '', ${isHidden ? 1 : 0}, '${(remark || '').replace(/'/g, "''")}')`);
  }
  
  saveDb();
  return { success: true };
}

// 设置部门的分类
async function setDeptCategory(deptId, categoryId) {
  await initDb();
  
  const check = db.exec(`SELECT id, remark FROM ClassificationSettings WHERE type = 'department' AND target_id = ${deptId}`);
  
  if (check[0] && check[0].values.length > 0) {
    // 更新现有记录
    const currentRemark = check[0].values[0][1] || '';
    // 移除旧的分类标记
    const newRemark = currentRemark.replace(/cat:\d+:/g, '');
    // 添加新的分类标记
    const finalRemark = categoryId > 0 ? `cat:${categoryId}:${newRemark}` : newRemark;
    db.run(`UPDATE ClassificationSettings SET remark = '${finalRemark}', update_time = datetime('now', 'localtime') WHERE type = 'department' AND target_id = ${deptId}`);
  } else {
    // 新增记录
    const remark = categoryId > 0 ? `cat:${categoryId}:` : '';
    db.run(`INSERT INTO ClassificationSettings (type, target_id, target_name, target_code, is_hidden, remark) VALUES ('department', ${deptId}, '', '', 0, '${remark}')`);
  }
  
  saveDb();
  return { success: true };
}

// ============ 部门操作 ============

// 获取所有部门（排除隐藏的部门）
async function getDepartments() {
  await initDb();
  
  // 获取隐藏的部门ID
  const hiddenDepts = await getHiddenDepartments();
  let excludeFilter = '';
  if (hiddenDepts.length > 0) {
    excludeFilter = ` WHERE DEPTID NOT IN (${hiddenDepts.join(',')})`;
  }
  
  const result = db.exec(`SELECT DEPTID, DEPTNAME, SUPDEPTID FROM DEPARTMENTS${excludeFilter} ORDER BY SUPDEPTID, DEPTID`);
  if (!result[0]) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// ============ 员工操作 ============

// 获取所有员工
async function getEmployees(deptId) {
  await initDb();
  let sql = 'SELECT USERID, BADGENUMBER, NAME, DEFAULTDEPTID FROM USERINFO WHERE 1=1';
  
  if (deptId) {
    sql += ` AND DEFAULTDEPTID = ${deptId}`;
  }
  sql += ' ORDER BY BADGENUMBER';
  
  const result = db.exec(sql);
  if (!result[0]) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// ============ 考勤记录操作 ============

// 获取考勤汇总（按部门）
async function getAttendanceSummary(startDate, endDate) {
  await initDb();
  
  // 获取隐藏的部门ID和员工ID
  const hiddenDepts = await getHiddenDepartments();
  const hiddenEmps = await getHiddenEmployees();
  
  // 构建排除条件
  let empExclude = '';
  if (hiddenEmps.length > 0) {
    empExclude = ` AND u.USERID NOT IN (${hiddenEmps.join(',')})`;
  }
  
  // 考勤记录数（排除隐藏）
  let recordSql = 'SELECT COUNT(*) as cnt FROM CHECKINOUT c WHERE 1=1';
  if (startDate) recordSql += ` AND c.CHECKTIME >= '${startDate}'`;
  if (endDate) recordSql += ` AND c.CHECKTIME <= '${endDate}'`;
  recordSql += empExclude;
  
  const recordResult = db.exec(recordSql);
  const totalRecords = recordResult[0] ? recordResult[0].values[0][0] : 0;
  
  // 员工总数（排除隐藏）
  const empResult = db.exec('SELECT COUNT(*) as cnt FROM USERINFO u WHERE DefaultDeptID IS NOT NULL' + empExclude);
  const totalEmployees = empResult[0] ? empResult[0].values[0][0] : 0;
  
  // 按部门统计
  const deptStats = db.exec(`
    SELECT 
      d.DEPTID,
      d.DEPTNAME,
      COUNT(DISTINCT u.USERID) as employeeCount,
      COUNT(c.CHECKTIME) as checkInCount
    FROM DEPARTMENTS d
    LEFT JOIN USERINFO u ON d.DEPTID = u.DEFAULTDEPTID
    LEFT JOIN CHECKINOUT c ON u.USERID = c.USERID
    WHERE d.DEPTID > 0
    GROUP BY d.DEPTID, d.DEPTNAME
    ORDER BY employeeCount DESC
  `);
  
  const departments = deptStats[0] ? deptStats[0].values.map(row => ({
    DEPTID: row[0],
    DEPTNAME: row[1],
    employeeCount: row[2] || 0,
    checkInCount: row[3] || 0
  })) : [];
  
  return {
    totalEmployees,
    totalRecords,
    departments
  };
}

// 获取考勤明细
async function getAttendanceDetail(startDate, endDate, deptId, userId, userName, page, pageSize) {
  await initDb();
  
  // 获取隐藏的员工ID
  const hiddenEmps = await getHiddenEmployees();
  let empExclude = '';
  if (hiddenEmps.length > 0) {
    empExclude = ` AND u.USERID NOT IN (${hiddenEmps.join(',')})`;
  }
  
  // 构建查询条件
  let dateFilter = '';
  let deptFilter = '';
  let userFilter = '';
  
  if (startDate) dateFilter += ` AND c.CHECKTIME >= '${startDate}'`;
  if (endDate) dateFilter += ` AND c.CHECKTIME <= '${endDate}'`;
  if (deptId) deptFilter = ` AND u.DEFAULTDEPTID = ${deptId}`;
  if (userId) userFilter = ` AND u.USERID = ${userId}`;
  if (userName) userFilter = ` AND u.NAME LIKE '%${userName.replace(/'/g, "''")}%'`;
  
  const whereClause = `WHERE 1=1 ${dateFilter} ${deptFilter} ${userFilter} ${empExclude}`;
  
  // 获取总数
  const countResult = db.exec(`
    SELECT COUNT(DISTINCT u.USERID) as total
    FROM USERINFO u
    INNER JOIN CHECKINOUT c ON u.USERID = c.USERID
    ${whereClause}
  `);
  const total = countResult[0] ? countResult[0].values[0][0] : 0;
  
  // 分页
  const offset = (page - 1) * pageSize;
  
  const detailResult = db.exec(`
    SELECT 
      u.USERID,
      u.BADGENUMBER AS 工号,
      u.NAME AS 姓名,
      d.DEPTNAME AS 部门,
      SUBSTR(c.CHECKTIME, 1, 10) AS 打卡日期,
      MIN(SUBSTR(c.CHECKTIME, 12, 8)) AS 上班打卡,
      MAX(SUBSTR(c.CHECKTIME, 12, 8)) AS 下班打卡,
      COUNT(*) AS 打卡次数
    FROM USERINFO u
    INNER JOIN CHECKINOUT c ON u.USERID = c.USERID
    LEFT JOIN DEPARTMENTS d ON u.DEFAULTDEPTID = d.DEPTID
    ${whereClause}
    GROUP BY u.USERID, u.BADGENUMBER, u.NAME, d.DEPTNAME, SUBSTR(c.CHECKTIME, 1, 10)
    ORDER BY 打卡日期 DESC, u.BADGENUMBER
    LIMIT ${pageSize} OFFSET ${offset}
  `);
  
  const records = detailResult[0] ? detailResult[0].values.map(row => ({
    USERID: row[0],
    '工号': row[1],
    '姓名': row[2],
    '部门': row[3],
    '打卡日期': row[4],
    '上班打卡': row[5],
    '下班打卡': row[6],
    '打卡次数': row[7]
  })) : [];
  
  return {
    records,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  };
}

// 同步部门数据
async function syncDepartments(departments) {
  await initDb();
  
  for (const dept of departments) {
    db.run(`INSERT OR REPLACE INTO DEPARTMENTS (DEPTID, DEPTNAME, SUPDEPTID) VALUES (${dept.DEPTID}, '${(dept.DEPTNAME || '').replace(/'/g, "''")}', ${dept.SUPDEPTID || 0})`);
  }
  
  saveDb();
}

// 同步员工数据
async function syncEmployees(employees) {
  await initDb();
  
  for (const emp of employees) {
    db.run(`INSERT OR REPLACE INTO USERINFO (USERID, BADGENUMBER, NAME, DEFAULTDEPTID) VALUES (${emp.USERID}, '${(emp.BADGENUMBER || '').replace(/'/g, "''")}', '${(emp.NAME || '').replace(/'/g, "''")}', ${emp.DEFAULTDEPTID || 0})`);
  }
  
  saveDb();
}

// 同步考勤记录
async function syncCheckinout(records) {
  await initDb();
  
  // 使用事务批量插入
  db.run('BEGIN TRANSACTION');
  
  let count = 0;
  const seen = new Set();
  
  try {
    for (const rec of records) {
      // 将 CHECKTIME 转换为字符串
      const checkTime = rec.CHECKTIME instanceof Date 
        ? rec.CHECKTIME.toISOString() 
        : String(rec.CHECKTIME || '');
      const userId = parseInt(rec.USERID) || 0;
      const key = `${userId}_${checkTime}`;
      
      if (!seen.has(key)) {
        seen.add(key);
        db.run(`INSERT INTO CHECKINOUT (USERID, CHECKTIME) VALUES (${userId}, '${checkTime.replace(/'/g, "''")}')`);
        count++;
      }
    }
    db.run('COMMIT');
  } catch (e) {
    db.run('ROLLBACK');
    // 不输出错误，只返回已插入的数量
  }
  
  return count;
}

// 清除考勤记录
async function clearCheckinout() {
  await initDb();
  db.run('DELETE FROM CHECKINOUT');
}

// ============ 部门分类操作 ============

// 获取所有部门分类
async function getDeptCategories() {
  await initDb();
  const result = db.exec('SELECT * FROM DeptCategories ORDER BY sort_order, id');
  if (!result[0]) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// 添加部门分类
async function addDeptCategory(name, color, sortOrder) {
  await initDb();
  db.run(`INSERT INTO DeptCategories (name, color, sort_order) VALUES ('${name.replace(/'/g, "''")}', '${color || '#2196F3'}', ${sortOrder || 0})`);
  saveDb();
  
  const result = db.exec('SELECT last_insert_rowid() as id');
  return { success: true, id: result[0].values[0][0] };
}

// 删除部门分类
async function deleteDeptCategory(id) {
  await initDb();
  // 先将该分类的部门移回"未分类"
  const depts = await getClassificationList('department');
  for (const dept of depts) {
    if (dept.remark && dept.remark.startsWith('cat:' + id + ':')) {
      // 移除分类标记
      const newRemark = dept.remark.replace('cat:' + id + ':', '');
      db.run(`UPDATE ClassificationSettings SET remark = '${newRemark}' WHERE id = ${dept.id}`);
    }
  }
  db.run(`DELETE FROM DeptCategories WHERE id = ${id}`);
  saveDb();
  return { success: true };
}

// 更新部门分类
async function updateDeptCategory(id, name, color, sortOrder) {
  await initDb();
  db.run(`UPDATE DeptCategories SET name = '${name.replace(/'/g, "''")}', color = '${color || '#2196F3'}', sort_order = ${sortOrder || 0} WHERE id = ${id}`);
  saveDb();
  return { success: true };
}

// 获取考勤记录数量
async function getCheckinoutCount() {
  await initDb();
  const result = db.exec('SELECT COUNT(*) FROM CHECKINOUT');
  return result[0] ? result[0].values[0][0] : 0;
}

// 批量保存
async function batchSave() {
  saveDb();
}

// ============ 员工排班操作 ============

// 获取员工的排班数据（指定日期范围）
async function getEmployeeShiftSchedule(userId, startDate, endDate) {
  await initDb();
  
  let sql = `SELECT * FROM EmployeeShiftSchedule WHERE 1=1`;
  const params = {};
  
  if (userId) {
    sql += ` AND user_id = @userId`;
    params.userId = userId;
  }
  if (startDate) {
    sql += ` AND schedule_date >= @startDate`;
    params.startDate = startDate;
  }
  if (endDate) {
    sql += ` AND schedule_date <= @endDate`;
    params.endDate = endDate;
  }
  
  sql += ` ORDER BY user_id, schedule_date`;
  
  const stmt = db.prepare(sql);
  if (params.userId) stmt.bind({ '@userId': params.userId });
  if (params.startDate) stmt.bind({ '@startDate': params.startDate });
  if (params.endDate) stmt.bind({ '@endDate': params.endDate });
  
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  
  return results;
}

// 设置单个员工的单日排班
async function setEmployeeShift(userId, scheduleDate, categoryId) {
  await initDb();
  
  const check = db.exec(`SELECT id FROM EmployeeShiftSchedule WHERE user_id = ${userId} AND schedule_date = '${scheduleDate}'`);
  
  if (check[0] && check[0].values.length > 0) {
    // 更新现有记录
    db.run(`UPDATE EmployeeShiftSchedule SET category_id = ${categoryId}, update_time = datetime('now', 'localtime') WHERE user_id = ${userId} AND schedule_date = '${scheduleDate}'`);
  } else {
    // 新增记录
    db.run(`INSERT INTO EmployeeShiftSchedule (user_id, schedule_date, category_id) VALUES (${userId}, '${scheduleDate}', ${categoryId})`);
  }
  
  saveDb();
  return { success: true };
}

// 批量设置员工排班
async function setBatchEmployeeShift(userId, dates, categoryId) {
  await initDb();
  
  for (const date of dates) {
    const check = db.exec(`SELECT id FROM EmployeeShiftSchedule WHERE user_id = ${userId} AND schedule_date = '${date}'`);
    
    if (check[0] && check[0].values.length > 0) {
      db.run(`UPDATE EmployeeShiftSchedule SET category_id = ${categoryId}, update_time = datetime('now', 'localtime') WHERE user_id = ${userId} AND schedule_date = '${date}'`);
    } else {
      db.run(`INSERT INTO EmployeeShiftSchedule (user_id, schedule_date, category_id) VALUES (${userId}, '${date}', ${categoryId})`);
    }
  }
  
  saveDb();
  return { success: true, count: dates.length };
}

// 删除员工的排班记录
async function deleteEmployeeShift(userId, scheduleDate) {
  await initDb();
  
  if (userId && scheduleDate) {
    db.run(`DELETE FROM EmployeeShiftSchedule WHERE user_id = ${userId} AND schedule_date = '${scheduleDate}'`);
  } else if (userId) {
    db.run(`DELETE FROM EmployeeShiftSchedule WHERE user_id = ${userId}`);
  } else if (scheduleDate) {
    db.run(`DELETE FROM EmployeeShiftSchedule WHERE schedule_date = '${scheduleDate}'`);
  }
  
  saveDb();
  return { success: true };
}

// 获取部门下所有员工的排班数据
async function getDeptEmployeeShiftSchedule(deptId, startDate, endDate) {
  await initDb();
  
  // 获取该部门的员工
  const empResult = db.exec(`SELECT USERID, BADGENUMBER, NAME FROM USERINFO WHERE DEFAULTDEPTID = ${deptId} ORDER BY BADGENUMBER`);
  const employees = empResult[0] ? empResult[0].values.map(row => ({
    USERID: row[0],
    BADGENUMBER: row[1],
    NAME: row[2]
  })) : [];
  
  // 获取排班数据
  let scheduleResult;
  if (employees.length > 0) {
    const empIds = employees.map(e => e.USERID).join(',');
    scheduleResult = db.exec(`
      SELECT user_id, schedule_date, category_id 
      FROM EmployeeShiftSchedule 
      WHERE user_id IN (${empIds}) 
        AND schedule_date >= '${startDate}' 
        AND schedule_date <= '${endDate}'
      ORDER BY user_id, schedule_date
    `);
  } else {
    scheduleResult = [{ columns: [], values: [] }];
  }
  
  // 构建排班映射
  const scheduleMap = {};
  if (scheduleResult[0]) {
    scheduleResult[0].values.forEach(row => {
      const key = `${row[0]}_${row[1]}`;
      scheduleMap[key] = row[2];
    });
  }
  
  // 为每个员工添加排班信息
  const weekDays = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = d.toISOString().split('T')[0];
    weekDays.push({
      date: dateStr,
      dayName: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
    });
  }
  
  return employees.map(emp => ({
    ...emp,
    weekDays: weekDays.map(day => ({
      date: day.date,
      dayName: day.dayName,
      categoryId: scheduleMap[`${emp.USERID}_${day.date}`] || 0
    }))
  }));
}

// ============ 部门人员分配操作 ============

// 获取部门的员工列表（使用自定义映射表，fallback到原始部门）
async function getDeptEmployees(deptId) {
  await initDb();
  
  // 首先检查自定义映射表
  let result = db.exec(`
    SELECT u.USERID, u.BADGENUMBER, u.NAME, u.DEFAULTDEPTID, d.DEPTNAME as deptName
    FROM DeptEmployeeMapping m
    JOIN USERINFO u ON m.user_id = u.USERID
    LEFT JOIN DEPARTMENTS d ON u.DEFAULTDEPTID = d.DEPTID
    WHERE m.dept_id = ${deptId}
    ORDER BY u.BADGENUMBER
  `);
  
  // 如果自定义映射表没有数据，使用原始部门
  if (!result[0] || result[0].values.length === 0) {
    result = db.exec(`
      SELECT u.USERID, u.BADGENUMBER, u.NAME, u.DEFAULTDEPTID, d.DEPTNAME as deptName
      FROM USERINFO u
      LEFT JOIN DEPARTMENTS d ON u.DEFAULTDEPTID = d.DEPTID
      WHERE u.DEFAULTDEPTID = ${deptId}
      ORDER BY u.BADGENUMBER
    `);
  }
  
  if (!result[0]) return [];
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// 添加员工到部门
async function addDeptEmployee(deptId, userId) {
  await initDb();
  db.run(`INSERT OR IGNORE INTO DeptEmployeeMapping (dept_id, user_id) VALUES (${deptId}, ${userId})`);
  saveDb();
  return { success: true };
}

// 从部门移除员工
async function removeDeptEmployee(deptId, userId) {
  await initDb();
  db.run(`DELETE FROM DeptEmployeeMapping WHERE dept_id = ${deptId} AND user_id = ${userId}`);
  saveDb();
  return { success: true };
}

// 清空部门的自定义员工列表（恢复到原始部门）
async function clearDeptEmployees(deptId) {
  await initDb();
  db.run(`DELETE FROM DeptEmployeeMapping WHERE dept_id = ${deptId}`);
  saveDb();
  return { success: true };
}

// 获取员工所属的部门（自定义映射优先）
async function getEmployeeDepartments(userId) {
  await initDb();
  
  // 首先检查自定义映射表
  let result = db.exec(`
    SELECT DISTINCT m.dept_id, d.DEPTNAME
    FROM DeptEmployeeMapping m
    JOIN DEPARTMENTS d ON m.dept_id = d.DEPTID
    WHERE m.user_id = ${userId}
  `);
  
  // 如果没有自定义映射，返回原始部门
  if (!result[0] || result[0].values.length === 0) {
    const emp = db.exec(`SELECT DEFAULTDEPTID FROM USERINFO WHERE USERID = ${userId}`);
    if (emp[0] && emp[0].values.length > 0) {
      const deptId = emp[0].values[0][0];
      if (deptId) {
        const dept = db.exec(`SELECT DEPTID, DEPTNAME FROM DEPARTMENTS WHERE DEPTID = ${deptId}`);
        if (dept[0]) {
          return [{ dept_id: deptId, DEPTNAME: dept[0].values[0][1] }];
        }
      }
    }
    return [];
  }
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

// 初始化所有员工的部门映射（基于原始DEFAULTDEPTID）
async function initDeptEmployeeMapping() {
  await initDb();
  
  // 清空现有映射
  db.run('DELETE FROM DeptEmployeeMapping');
  
  // 获取所有员工
  const employees = db.exec('SELECT USERID, DEFAULTDEPTID FROM USERINFO WHERE DEFAULTDEPTID IS NOT NULL');
  if (employees[0]) {
    const stmt = db.prepare('INSERT OR IGNORE INTO DeptEmployeeMapping (dept_id, user_id) VALUES (?, ?)');
    employees[0].values.forEach(row => {
      if (row[1]) {  // DEFAULTDEPTID not null
        stmt.run([row[1], row[0]]);
      }
    });
    stmt.free();
  }
  
  saveDb();
  return { success: true };
}

module.exports = {
  initDb,
  saveDb,
  closeDb,
  getClassificationList,
  getHiddenDepartments,
  getHiddenEmployees,
  updateClassification,
  getDepartments,
  getEmployees,
  getAttendanceSummary,
  getAttendanceDetail,
  syncDepartments,
  syncEmployees,
  syncCheckinout,
  clearCheckinout,
  getCheckinoutCount,
  batchSave,
  // 部门分类
  getDeptCategories,
  addDeptCategory,
  deleteDeptCategory,
  updateDeptCategory,
  setDeptCategory,
  // 员工排班
  getEmployeeShiftSchedule,
  setEmployeeShift,
  setBatchEmployeeShift,
  deleteEmployeeShift,
  getDeptEmployeeShiftSchedule,
  // 部门人员分配
  getDeptEmployees,
  addDeptEmployee,
  removeDeptEmployee,
  clearDeptEmployees,
  getEmployeeDepartments,
  initDeptEmployeeMapping
};
