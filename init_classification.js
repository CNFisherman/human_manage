/**
 * 分类管理初始化脚本
 * 
 * 功能：
 * 1. 创建本地 SQLite 数据库
 * 2. 从远程 SQL Server 同步部门、员工、考勤记录到本地
 * 3. 分类设置存储在本地，后续所有操作都在本地进行
 * 
 * 注意：此脚本只从远程读取数据，不修改远程数据库
 */

const localDb = require('./local_db');
const mssql = require('mssql');

// 默认班次分类
const DEFAULT_CATEGORIES = [
  { name: '办公室', color: '#4CAF50', sort: 1 },
  { name: '白班', color: '#2196F3', sort: 2 },
  { name: '三班倒', color: '#FF9800', sort: 3 }
];

const REMOTE_CONFIG = {
  server: '10.194.1.5',
  port: 1433,
  user: 'sa',
  password: 'phoenix',
  database: 'kq',
  options: { encrypt: false, trustServerCertificate: true }
};

const KQ_JT_CONFIG = {
  server: '10.194.1.5',
  port: 1433,
  user: 'sa',
  password: 'phoenix',
  database: 'kq_jt',
  options: { encrypt: false, trustServerCertificate: true }
};

// 从远程 SQL Server 读取数据（只读）
async function fetchFromRemote(sql, config) {
  try {
    const pool = await mssql.connect(config);
    const result = await pool.request().query(sql);
    await pool.close();
    return result.recordset;
  } catch (e) {
    console.error('读取数据失败:', e.message);
    return [];
  }
}

// 同步单个数据库的完整数据
async function syncDatabase(dbName, config, companyName) {
  console.log(`\n========== 同步 ${companyName} (${dbName}) ==========`);
  
  // 1. 同步部门
  console.log(`\n1. 同步部门数据...`);
  const departments = await fetchFromRemote('SELECT DEPTID, DEPTNAME, SUPDEPTID FROM DEPARTMENTS', config);
  if (departments.length > 0) {
    await localDb.syncDepartments(departments);
    console.log(`   已同步 ${departments.length} 个部门`);
  }
  
  // 2. 同步员工
  console.log(`\n2. 同步员工数据...`);
  const employees = await fetchFromRemote('SELECT USERID, BADGENUMBER, NAME, DEFAULTDEPTID FROM USERINFO', config);
  if (employees.length > 0) {
    await localDb.syncEmployees(employees);
    console.log(`   已同步 ${employees.length} 个员工`);
  }
  
  // 3. 同步考勤记录
  console.log(`\n3. 同步考勤记录...`);
  const batchSize = 5000;
  let totalSynced = 0;
  
  // 先清除旧数据
  await localDb.clearCheckinout();
  
  // 分批获取考勤记录
  let offset = 0;
  let hasMore = true;
  
  while (hasMore) {
    const checkinout = await fetchFromRemote(`
      SELECT USERID, CHECKTIME 
      FROM CHECKINOUT 
      ORDER BY CHECKTIME DESC
      OFFSET ${offset} ROWS FETCH NEXT ${batchSize} ROWS ONLY
    `, config);
    
    if (checkinout.length === 0) {
      hasMore = false;
      break;
    }
    
    const synced = await localDb.syncCheckinout(checkinout);
    totalSynced += synced;
    offset += batchSize;
    process.stdout.write(`\r   已同步 ${totalSynced} 条...`);
    
    if (checkinout.length < batchSize) {
      hasMore = false;
    }
  }
  
  console.log(`\n   共同步 ${totalSynced} 条考勤记录`);
  
  return {
    departments: departments.length,
    employees: employees.length,
    checkinout: totalSynced
  };
}

// 同步分类设置
async function syncClassification() {
  console.log('\n========== 同步分类设置 ==========');
  
  const departments = await localDb.getDepartments();
  const employees = await localDb.getEmployees();
  const categories = await localDb.getDeptCategories();
  
  // 找到"办公室"分类
  const officeCat = categories.find(c => c.name === '办公室');
  
  // 办公室部门关键词
  const officeKeywords = ['人力资源', '招标', '技术研发', '数字化转型', '财务处', '生产管理', '市场营销', '质量管理', '党委', '物资管理', '行政管理', '运营中心', '办公室'];
  
  let officeDeptCount = 0;
  
  // 同步部门到分类设置
  for (const dept of departments) {
    try {
      // 检查是否是办公室部门
      let categoryId = 0;
      if (officeCat && officeKeywords.some(k => dept.DEPTNAME.includes(k))) {
        categoryId = officeCat.id;
        officeDeptCount++;
      }
      
      await localDb.updateClassification('department', dept.DEPTID, dept.DEPTNAME, false, categoryId > 0 ? `cat:${categoryId}:` : '');
      
      // 如果有分类，也设置部门分类
      if (categoryId > 0) {
        await localDb.setDeptCategory(dept.DEPTID, categoryId);
      }
    } catch (e) {
      // 忽略错误
    }
  }
  console.log(`已同步 ${departments.length} 个部门到分类设置`);
  if (officeCat) {
    console.log(`已自动识别 ${officeDeptCount} 个办公室部门`);
  }
  
  // 同步员工到分类设置
  for (const emp of employees) {
    try {
      await localDb.updateClassification('employee', emp.USERID, emp.NAME, false, emp.BADGENUMBER);
    } catch (e) {
      // 忽略错误
    }
  }
  console.log(`已同步 ${employees.length} 个员工到分类设置`);
}

async function initClassificationTable() {
  try {
    console.log('============================================');
    console.log('       分类管理本地数据库初始化');
    console.log('============================================\n');
    console.log('说明:');
    console.log('  - 所有数据存储在本地 SQLite 数据库');
    console.log('  - 从远程 SQL Server 读取原始数据');
    console.log('  - 后续所有操作都在本地进行');
    console.log('  - 远程数据库不会被修改\n');
    
    // 1. 初始化本地数据库
    console.log('1. 初始化本地数据库...');
    await localDb.initDb();
    console.log('   本地数据库已就绪');
    
    // 2. 初始化默认班次分类
    console.log('\n2. 初始化班次分类...');
    for (const cat of DEFAULT_CATEGORIES) {
      await localDb.addDeptCategory(cat.name, cat.color, cat.sort);
    }
    console.log(`   已添加 ${DEFAULT_CATEGORIES.length} 个默认分类`);
    
    // 3. 同步 kq 数据库
    const kqResult = await syncDatabase('kq', REMOTE_CONFIG, '西电济变');
    
    // 4. 同步 kq_jt 数据库
    const kqJtResult = await syncDatabase('kq_jt', KQ_JT_CONFIG, '济特');
    
    // 5. 同步分类设置
    await syncClassification();
    
    // 6. 保存数据库
    console.log('\n========== 保存数据 ==========');
    await localDb.batchSave();
    console.log('   数据已保存');
    
    // 7. 统计
    console.log('\n========== 同步完成 ==========');
    console.log(`西电济变: ${kqResult.departments}部门, ${kqResult.employees}员工, ${kqResult.checkinout}考勤`);
    console.log(`济特: ${kqJtResult.departments}部门, ${kqJtResult.employees}员工, ${kqJtResult.checkinout}考勤`);
    
    // 获取本地统计
    const hiddenDepts = await localDb.getHiddenDepartments();
    const hiddenEmps = await localDb.getHiddenEmployees();
    const classificationList = await localDb.getClassificationList();
    const deptCategories = await localDb.getDeptCategories();
    const checkinCount = await localDb.getCheckinoutCount();
    
    console.log(`\n本地数据库统计:`);
    console.log(`  - 班次分类: ${deptCategories.length} 个`);
    console.log(`  - 分类设置: ${classificationList.length} 条`);
    console.log(`  - 已隐藏部门: ${hiddenDepts.length} 个`);
    console.log(`  - 已隐藏员工: ${hiddenEmps.length} 个`);
    console.log(`  - 考勤记录: ${checkinCount} 条`);
    
    localDb.closeDb();
    console.log('\n============================================');
    console.log('           初始化完成！');
    console.log('============================================');
    
  } catch (e) {
    console.error('Error:', e.message);
    console.error(e.stack);
    localDb.closeDb();
  }
}

initClassificationTable();
