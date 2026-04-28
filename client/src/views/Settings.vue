<template>
  <div class="settings">
    <!-- 数据库连接信息 -->
    <el-card shadow="hover" style="margin-bottom: 20px;">
      <template #header>
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <span style="font-weight: 600;">数据库连接状态</span>
          <el-button type="primary" size="small" @click="refreshStatus" :loading="statusLoading">重新检测</el-button>
        </div>
      </template>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="连接状态">
          <el-tag :type="dbStatus.connected ? 'success' : 'danger'">
            {{ dbStatus.connected ? '已连接' : '未连接' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="数据库数量">{{ dbStatus.dbCount }}</el-descriptions-item>
      </el-descriptions>
      <el-alert
        v-if="!dbStatus.connected"
        type="warning"
        title="数据库连接失败"
        style="margin-top: 12px;"
        :closable="false"
      >
        <p>当前无法连接到数据库服务器。请检查：</p>
        <ul style="padding-left: 16px; margin: 4px 0;">
          <li>确认服务器 IP 和端口是否正确（当前配置: 10.194.1.5:1433）</li>
          <li>确认部署服务器与数据库服务器在同一网段</li>
          <li>确认 SQL Server 已启用 TCP/IP 协议（SQL Server 配置管理器中检查）</li>
          <li>确认防火墙放行了 1433 端口</li>
          <li>确认 SQL Server 允许远程连接</li>
        </ul>
      </el-alert>
      <el-alert
        v-else
        type="info"
        style="margin-top: 12px;"
        :closable="false"
      >
        <template #title>
          <span>已发现的数据库（常见说明）：<b>kq</b>=考勤库, <b>kq_jt</b>=集团考勤, <b>mis</b>=管理系统, <b>card2018</b>=打卡数据</span>
        </template>
      </el-alert>
      <p style="color: #909399; font-size: 12px; margin-top: 12px;">
        数据库连接配置在 .env 文件中修改，修改后需重启服务
      </p>
    </el-card>

    <!-- 人员表配置 -->
    <el-card shadow="hover" style="margin-bottom: 20px;">
      <template #header>
        <span style="font-weight: 600;">人员信息表配置</span>
      </template>
      <el-form :model="employeeForm" label-width="120px">
        <el-form-item label="数据库">
          <el-select v-model="employeeForm.dbName" placeholder="选择数据库" @change="onEmployeeDbChange" style="width: 100%;">
            <el-option v-for="db in databases" :key="db.name" :label="db.name" :value="db.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="数据表">
          <el-select v-model="employeeForm.tableKey" placeholder="选择人员表" @change="onEmployeeTableChange" style="width: 100%;" :disabled="!employeeForm.dbName">
            <el-option
              v-for="t in employeeTables"
              :key="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
              :label="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
              :value="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="姓名列">
          <el-select v-model="employeeForm.nameColumn" placeholder="选择姓名列" style="width: 100%;" :disabled="!employeeForm.tableKey">
            <el-option v-for="c in employeeColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>
        <el-form-item label="工号列">
          <el-select v-model="employeeForm.idColumn" placeholder="选择工号列" style="width: 100%;" :disabled="!employeeForm.tableKey">
            <el-option v-for="c in employeeColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>
        <el-form-item label="部门列">
          <el-select v-model="employeeForm.deptColumn" placeholder="选择部门列" clearable style="width: 100%;" :disabled="!employeeForm.tableKey">
            <el-option v-for="c in employeeColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>

        <!-- 数据预览 -->
        <el-form-item v-if="employeeSampleData.length" label="数据预览">
          <el-table :data="employeeSampleData" size="small" border max-height="200" style="width: 100%;">
            <el-table-column
              v-for="col in employeeColumns.slice(0, 8)"
              :key="col.COLUMN_NAME"
              :prop="col.COLUMN_NAME"
              :label="col.COLUMN_NAME"
              min-width="100"
              show-overflow-tooltip
            />
          </el-table>
        </el-form-item>

        <el-form-item>
          <el-button type="primary" @click="saveEmployeeConfig">保存人员表配置</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- 考勤表配置 -->
    <el-card shadow="hover" style="margin-bottom: 20px;">
      <template #header>
        <span style="font-weight: 600;">考勤记录表配置</span>
      </template>
      <el-form :model="attendanceForm" label-width="120px">
        <el-form-item label="数据库">
          <el-select v-model="attendanceForm.dbName" placeholder="选择数据库" @change="onAttendanceDbChange" style="width: 100%;">
            <el-option v-for="db in databases" :key="db.name" :label="db.name" :value="db.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="数据表">
          <el-select v-model="attendanceForm.tableKey" placeholder="选择考勤表" @change="onAttendanceTableChange" style="width: 100%;" :disabled="!attendanceForm.dbName">
            <el-option
              v-for="t in attendanceTables"
              :key="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
              :label="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
              :value="`${t.TABLE_SCHEMA}.${t.TABLE_NAME}`"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="员工标识列">
          <el-select v-model="attendanceForm.employeeColumn" placeholder="选择员工标识列" style="width: 100%;" :disabled="!attendanceForm.tableKey">
            <el-option v-for="c in attendanceColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>
        <el-form-item label="日期列">
          <el-select v-model="attendanceForm.dateColumn" placeholder="选择日期列" style="width: 100%;" :disabled="!attendanceForm.tableKey">
            <el-option v-for="c in attendanceColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>
        <el-form-item label="时间列">
          <el-select v-model="attendanceForm.timeColumn" placeholder="选择时间列" clearable style="width: 100%;" :disabled="!attendanceForm.tableKey">
            <el-option v-for="c in attendanceColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>
        <el-form-item label="打卡类型列">
          <el-select v-model="attendanceForm.typeColumn" placeholder="选择打卡类型列" clearable style="width: 100%;" :disabled="!attendanceForm.tableKey">
            <el-option v-for="c in attendanceColumns" :key="c.COLUMN_NAME" :label="`${c.COLUMN_NAME} (${c.DATA_TYPE})`" :value="c.COLUMN_NAME" />
          </el-select>
        </el-form-item>

        <!-- 数据预览 -->
        <el-form-item v-if="attendanceSampleData.length" label="数据预览">
          <el-table :data="attendanceSampleData" size="small" border max-height="200" style="width: 100%;">
            <el-table-column
              v-for="col in attendanceColumns.slice(0, 8)"
              :key="col.COLUMN_NAME"
              :prop="col.COLUMN_NAME"
              :label="col.COLUMN_NAME"
              min-width="100"
              show-overflow-tooltip
            />
          </el-table>
        </el-form-item>

        <el-form-item>
          <el-button type="primary" @click="saveAttendanceConfig">保存考勤表配置</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- SQL查询工具 -->
    <el-card shadow="hover">
      <template #header>
        <span style="font-weight: 600;">SQL查询工具（只读）</span>
      </template>
      <el-input
        v-model="sqlQuery"
        type="textarea"
        :rows="4"
        placeholder="输入 SELECT 查询语句..."
        style="margin-bottom: 12px;"
      />
      <el-row :gutter="12">
        <el-col :span="4">
          <el-select v-model="sqlDbName" placeholder="选择数据库" style="width: 100%;">
            <el-option v-for="db in databases" :key="db.name" :label="db.name" :value="db.name" />
          </el-select>
        </el-col>
        <el-col :span="4">
          <el-button type="primary" @click="executeSqlQuery" :loading="sqlLoading">执行查询</el-button>
        </el-col>
      </el-row>
      <el-table
        v-if="sqlResult.length"
        :data="sqlResult"
        size="small"
        border
        stripe
        max-height="400"
        style="margin-top: 12px; width: 100%;"
      >
        <el-table-column
          v-for="col in sqlColumns"
          :key="col"
          :prop="col"
          :label="col"
          min-width="120"
          show-overflow-tooltip
        />
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import {
  checkStatus, getDatabases, getTables, getTableColumns,
  getTableSampleData, executeQuery,
} from '../utils/api';
import store, { setEmployeeTable, setAttendanceTable, setCurrentDatabase } from '../utils/store';

const statusLoading = ref(false);
const dbStatus = reactive({ connected: false, dbCount: 0 });
const databases = ref([]);

// 人员表配置
const employeeForm = reactive({
  dbName: store.employeeTable.dbName || '',
  tableKey: store.employeeTable.schema && store.employeeTable.tableName
    ? `${store.employeeTable.schema}.${store.employeeTable.tableName}` : '',
  nameColumn: store.employeeTable.nameColumn || '',
  idColumn: store.employeeTable.idColumn || '',
  deptColumn: store.employeeTable.deptColumn || '',
});
const employeeTables = ref([]);
const employeeColumns = ref([]);
const employeeSampleData = ref([]);

// 考勤表配置
const attendanceForm = reactive({
  dbName: store.attendanceTable.dbName || '',
  tableKey: store.attendanceTable.schema && store.attendanceTable.tableName
    ? `${store.attendanceTable.schema}.${store.attendanceTable.tableName}` : '',
  employeeColumn: store.attendanceTable.employeeColumn || '',
  dateColumn: store.attendanceTable.dateColumn || '',
  timeColumn: store.attendanceTable.timeColumn || '',
  typeColumn: store.attendanceTable.typeColumn || '',
});
const attendanceTables = ref([]);
const attendanceColumns = ref([]);
const attendanceSampleData = ref([]);

// SQL查询
const sqlQuery = ref('');
const sqlDbName = ref('');
const sqlLoading = ref(false);
const sqlResult = ref([]);
const sqlColumns = ref([]);

async function refreshStatus() {
  statusLoading.value = true;
  try {
    const res = await checkStatus();
    dbStatus.connected = res.success;
    if (res.success) {
      const dbRes = await getDatabases();
      if (dbRes.success) {
        databases.value = dbRes.data;
        dbStatus.dbCount = dbRes.data.length;
      }
    }
  } finally {
    statusLoading.value = false;
  }
}

async function onEmployeeDbChange(dbName) {
  employeeForm.tableKey = '';
  employeeColumns.value = [];
  employeeSampleData.value = [];
  try {
    const res = await getTables(dbName);
    if (res.success) employeeTables.value = res.data;
  } catch {}
}

async function onEmployeeTableChange(tableKey) {
  const [schema, tableName] = tableKey.split('.');
  employeeColumns.value = [];
  employeeSampleData.value = [];
  try {
    const colRes = await getTableColumns(employeeForm.dbName, schema, tableName);
    if (colRes.success) employeeColumns.value = colRes.data;
    const sampleRes = await getTableSampleData(employeeForm.dbName, schema, tableName, 5);
    if (sampleRes.success) employeeSampleData.value = sampleRes.data;

    // 智能猜测列映射
    for (const col of colRes.data) {
      const name = col.COLUMN_NAME.toLowerCase();
      if (!employeeForm.nameColumn && (name.includes('name') || name.includes('姓名') || name.includes('xm') || name.includes('username') || name.includes('realname'))) {
        employeeForm.nameColumn = col.COLUMN_NAME;
      }
      if (!employeeForm.idColumn && (name.includes('id') || name.includes('code') || name.includes('编号') || name.includes('工号') || name.includes('gh') || name.includes('empid') || name.includes('userid') || name.includes('staffid') || name.includes('人员id'))) {
        employeeForm.idColumn = col.COLUMN_NAME;
      }
      if (!employeeForm.deptColumn && (name.includes('dept') || name.includes('department') || name.includes('部门') || name.includes('bm') || name.includes('单位') || name.includes('dw'))) {
        employeeForm.deptColumn = col.COLUMN_NAME;
      }
    }
  } catch {}
}

async function onAttendanceDbChange(dbName) {
  attendanceForm.tableKey = '';
  attendanceColumns.value = [];
  attendanceSampleData.value = [];
  try {
    const res = await getTables(dbName);
    if (res.success) attendanceTables.value = res.data;
  } catch {}
}

async function onAttendanceTableChange(tableKey) {
  const [schema, tableName] = tableKey.split('.');
  attendanceColumns.value = [];
  attendanceSampleData.value = [];
  try {
    const colRes = await getTableColumns(attendanceForm.dbName, schema, tableName);
    if (colRes.success) attendanceColumns.value = colRes.data;
    const sampleRes = await getTableSampleData(attendanceForm.dbName, schema, tableName, 5);
    if (sampleRes.success) attendanceSampleData.value = sampleRes.data;

    // 智能猜测列映射
    for (const col of colRes.data) {
      const name = col.COLUMN_NAME.toLowerCase();
      if (!attendanceForm.employeeColumn && (name.includes('emp') || name.includes('user') || name.includes('staff') || name.includes('员工') || name.includes('人员') || name.includes('ry') || name.includes('yg') || name.includes('工号') || name.includes('gh') || name.includes('userid') || name.includes('empid'))) {
        attendanceForm.employeeColumn = col.COLUMN_NAME;
      }
      if (!attendanceForm.dateColumn && (name.includes('date') || name.includes('日期') || name.includes('day') || name.includes('rq') || name.includes('dt') || name.includes('打卡日期') || name.includes('考勤日期'))) {
        attendanceForm.dateColumn = col.COLUMN_NAME;
      }
      if (!attendanceForm.timeColumn && (name.includes('time') || name.includes('时间') || name.includes('sj') || name.includes('打卡时间') || name.includes('考勤时间') || name.includes('clock'))) {
        attendanceForm.timeColumn = col.COLUMN_NAME;
      }
      if (!attendanceForm.typeColumn && (name.includes('type') || name.includes('kind') || name.includes('类型') || name.includes('状态') || name.includes('lx') || name.includes('zt') || name.includes('flag') || name.includes('方向') || name.includes('fx') || name.includes('inout') || name.includes('io'))) {
        attendanceForm.typeColumn = col.COLUMN_NAME;
      }
    }
  } catch {}
}

function saveEmployeeConfig() {
  if (!employeeForm.dbName || !employeeForm.tableKey) {
    ElMessage.warning('请选择数据库和数据表');
    return;
  }
  const [schema, tableName] = employeeForm.tableKey.split('.');
  setEmployeeTable({
    dbName: employeeForm.dbName,
    schema,
    tableName,
    nameColumn: employeeForm.nameColumn,
    idColumn: employeeForm.idColumn,
    deptColumn: employeeForm.deptColumn,
  });
  setCurrentDatabase(employeeForm.dbName);
  ElMessage.success('人员表配置已保存');
}

function saveAttendanceConfig() {
  if (!attendanceForm.dbName || !attendanceForm.tableKey) {
    ElMessage.warning('请选择数据库和数据表');
    return;
  }
  const [schema, tableName] = attendanceForm.tableKey.split('.');
  setAttendanceTable({
    dbName: attendanceForm.dbName,
    schema,
    tableName,
    employeeColumn: attendanceForm.employeeColumn,
    dateColumn: attendanceForm.dateColumn,
    timeColumn: attendanceForm.timeColumn,
    typeColumn: attendanceForm.typeColumn,
  });
  setCurrentDatabase(attendanceForm.dbName);
  ElMessage.success('考勤表配置已保存');
}

async function executeSqlQuery() {
  if (!sqlQuery.value.trim()) {
    ElMessage.warning('请输入SQL语句');
    return;
  }
  sqlLoading.value = true;
  sqlResult.value = [];
  sqlColumns.value = [];
  try {
    const res = await executeQuery(sqlQuery.value, sqlDbName.value || undefined);
    if (res.success) {
      sqlResult.value = res.data;
      if (res.data.length > 0) {
        sqlColumns.value = Object.keys(res.data[0]);
      }
      ElMessage.success(`查询成功，返回 ${res.data.length} 条记录`);
    }
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    sqlLoading.value = false;
  }
}

onMounted(refreshStatus);
</script>
