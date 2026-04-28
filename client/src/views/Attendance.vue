<template>
  <div class="attendance">
    <!-- 未配置提示 -->
    <el-card v-if="!store.attendanceTable.tableName" shadow="hover">
      <el-empty description="尚未配置考勤记录表">
        <template #image>
          <el-icon :size="80" color="#E6A23C"><Setting /></el-icon>
        </template>
        <el-button type="primary" @click="$router.push('/settings')">
          前往设置配置考勤表
        </el-button>
      </el-empty>
    </el-card>

    <template v-else>
      <!-- 筛选栏 -->
      <el-card shadow="hover" style="margin-bottom: 16px;">
        <el-row :gutter="16" align="middle">
          <el-col :span="5">
            <el-date-picker
              v-model="dateRange"
              type="daterange"
              range-separator="至"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              value-format="YYYY-MM-DD"
              :shortcuts="dateShortcuts"
              style="width: 100%;"
            />
          </el-col>
          <el-col :span="4">
            <el-input v-model="searchEmployee" placeholder="搜索员工编号/姓名" clearable />
          </el-col>
          <el-col :span="6">
            <el-button type="primary" @click="handleSearch" :loading="loading">查询</el-button>
            <el-button @click="handleReset">重置</el-button>
            <el-button @click="exportAttendance">导出</el-button>
          </el-col>
          <el-col :span="9" style="text-align: right;">
            <el-tag type="info">数据源: {{ store.attendanceTable.dbName }}.{{ store.attendanceTable.schema }}.{{ store.attendanceTable.tableName }}</el-tag>
          </el-col>
        </el-row>
      </el-card>

      <!-- 统计快览 -->
      <el-row :gutter="16" style="margin-bottom: 16px;">
        <el-col :span="6">
          <el-card shadow="hover" class="mini-stat">
            <div class="mini-stat-label">总打卡记录</div>
            <div class="mini-stat-value">{{ stats.totalRecords.toLocaleString() }}</div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="mini-stat">
            <div class="mini-stat-label">涉及员工数</div>
            <div class="mini-stat-value">{{ stats.employeeCount }}</div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="mini-stat">
            <div class="mini-stat-label">日期范围</div>
            <div class="mini-stat-value" style="font-size: 14px;">{{ stats.dateRange }}</div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="mini-stat">
            <div class="mini-stat-label">日均打卡</div>
            <div class="mini-stat-value">{{ stats.dailyAvg }}</div>
          </el-card>
        </el-col>
      </el-row>

      <!-- 数据表格 -->
      <el-card shadow="hover">
        <el-table
          :data="attendanceData"
          size="default"
          border
          stripe
          v-loading="loading"
          style="width: 100%"
        >
          <el-table-column
            v-for="col in displayColumns"
            :key="col.COLUMN_NAME"
            :prop="col.COLUMN_NAME"
            :label="getColumnLabel(col)"
            min-width="140"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              {{ formatCellValue(row[col.COLUMN_NAME]) }}
            </template>
          </el-table-column>
        </el-table>

        <div style="margin-top: 16px; display: flex; justify-content: space-between; align-items: center;">
          <span style="color: #909399; font-size: 13px;">共 {{ pagination.total }} 条记录</span>
          <el-pagination
            v-model:current-page="pagination.page"
            v-model:page-size="pagination.pageSize"
            :total="pagination.total"
            :page-sizes="[20, 50, 100]"
            layout="sizes, prev, pager, next"
            @current-change="loadData"
            @size-change="loadData"
          />
        </div>
      </el-card>
    </template>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { getTableData, getTableColumns } from '../utils/api';
import store from '../utils/store';
import dayjs from 'dayjs';

const loading = ref(false);
const dateRange = ref(null);
const searchEmployee = ref('');
const attendanceData = ref([]);
const columns = ref([]);
const pagination = reactive({ page: 1, pageSize: 20, total: 0 });

const stats = reactive({
  totalRecords: 0,
  employeeCount: 0,
  dateRange: '-',
  dailyAvg: '-',
});

const dateShortcuts = [
  { text: '今天', value: () => { const t = dayjs().format('YYYY-MM-DD'); return [t, t]; } },
  { text: '本周', value: () => [dayjs().startOf('week').format('YYYY-MM-DD'), dayjs().endOf('week').format('YYYY-MM-DD')] },
  { text: '本月', value: () => [dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().endOf('month').format('YYYY-MM-DD')] },
  { text: '最近30天', value: () => [dayjs().subtract(30, 'day').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')] },
  { text: '最近90天', value: () => [dayjs().subtract(90, 'day').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')] },
];

const displayColumns = computed(() => columns.value.slice(0, 15));

function getColumnLabel(col) {
  const empCol = store.attendanceTable.employeeColumn;
  const dateCol = store.attendanceTable.dateColumn;
  const timeCol = store.attendanceTable.timeColumn;
  const typeCol = store.attendanceTable.typeColumn;
  
  if (col.COLUMN_NAME === empCol) return `${col.COLUMN_NAME} (员工)`;
  if (col.COLUMN_NAME === dateCol) return `${col.COLUMN_NAME} (日期)`;
  if (col.COLUMN_NAME === timeCol) return `${col.COLUMN_NAME} (时间)`;
  if (col.COLUMN_NAME === typeCol) return `${col.COLUMN_NAME} (类型)`;
  return col.COLUMN_NAME;
}

function formatCellValue(val) {
  if (val === null || val === undefined) return '-';
  if (val instanceof Date) return val.toLocaleString('zh-CN');
  return String(val);
}

async function loadData() {
  if (!store.attendanceTable.tableName) return;
  loading.value = true;
  try {
    if (columns.value.length === 0) {
      const colRes = await getTableColumns(
        store.attendanceTable.dbName,
        store.attendanceTable.schema,
        store.attendanceTable.tableName
      );
      if (colRes.success) columns.value = colRes.data;
    }

    const filters = {};
    if (searchEmployee.value) {
      const empCol = store.attendanceTable.employeeColumn;
      if (empCol) filters[empCol] = searchEmployee.value;
    }

    const res = await getTableData(
      store.attendanceTable.dbName,
      store.attendanceTable.schema,
      store.attendanceTable.tableName,
      { page: pagination.page, pageSize: pagination.pageSize, filters: JSON.stringify(filters) }
    );
    if (res.success) {
      attendanceData.value = res.data.data;
      pagination.total = res.data.total;
      updateStats();
    }
  } catch (err) {
    console.error('加载考勤数据失败:', err);
  } finally {
    loading.value = false;
  }
}

function updateStats() {
  stats.totalRecords = pagination.total;
  // 简单统计
  const empSet = new Set();
  const dateSet = new Set();
  for (const row of attendanceData.value) {
    const empCol = store.attendanceTable.employeeColumn;
    const dateCol = store.attendanceTable.dateColumn;
    if (empCol && row[empCol]) empSet.add(row[empCol]);
    if (dateCol && row[dateCol]) {
      const d = row[dateCol];
      dateSet.add(typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10));
    }
  }
  stats.employeeCount = empSet.size || '-';
  if (dateSet.size > 0) {
    const dates = [...dateSet].sort();
    stats.dateRange = `${dates[0]} ~ ${dates[dates.length - 1]}`;
    stats.dailyAvg = Math.round(stats.totalRecords / dates.length);
  }
}

function handleSearch() {
  pagination.page = 1;
  loadData();
}

function handleReset() {
  dateRange.value = null;
  searchEmployee.value = '';
  pagination.page = 1;
  loadData();
}

function exportAttendance() {
  if (!attendanceData.value.length) return;
  const headers = displayColumns.value.map(c => c.COLUMN_NAME);
  const csvRows = [headers.join(',')];
  for (const row of attendanceData.value) {
    const values = headers.map(h => {
      let val = row[h];
      if (val === null || val === undefined) val = '';
      val = String(val);
      if (val.includes(',') || val.includes('"')) val = `"${val.replace(/"/g, '""')}"`;
      return val;
    });
    csvRows.push(values.join(','));
  }
  const BOM = '\uFEFF';
  const blob = new Blob([BOM + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `考勤数据_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

watch(() => store.attendanceTable.tableName, () => {
  columns.value = [];
  attendanceData.value = [];
  if (store.attendanceTable.tableName) loadData();
});

onMounted(() => {
  if (store.attendanceTable.tableName) loadData();
});
</script>

<style scoped>
.mini-stat {
  text-align: center;
}
.mini-stat :deep(.el-card__body) {
  padding: 16px;
}
.mini-stat-label {
  font-size: 13px;
  color: #909399;
}
.mini-stat-value {
  font-size: 24px;
  font-weight: 700;
  color: #303133;
  margin-top: 4px;
}
</style>
