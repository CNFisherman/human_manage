<template>
  <div class="employees">
    <!-- 未配置提示 -->
    <el-card v-if="!store.employeeTable.tableName" shadow="hover">
      <el-empty description="尚未配置人员信息表">
        <template #image>
          <el-icon :size="80" color="#E6A23C"><Setting /></el-icon>
        </template>
        <el-button type="primary" @click="$router.push('/settings')">
          前往设置配置人员表
        </el-button>
      </el-empty>
    </el-card>

    <!-- 已配置：显示人员数据 -->
    <template v-else>
      <!-- 搜索与操作栏 -->
      <el-card shadow="hover" style="margin-bottom: 16px;">
        <el-row :gutter="16" align="middle">
          <el-col :span="6">
            <el-input v-model="searchKeyword" placeholder="搜索人员..." :prefix-icon="Search" clearable @clear="handleSearch" @keyup.enter="handleSearch" />
          </el-col>
          <el-col :span="4">
            <el-button type="primary" @click="handleSearch" :loading="loading">查询</el-button>
            <el-button @click="exportEmployees">导出</el-button>
          </el-col>
          <el-col :span="14" style="text-align: right;">
            <el-tag type="info">数据源: {{ store.employeeTable.dbName }}.{{ store.employeeTable.schema }}.{{ store.employeeTable.tableName }}</el-tag>
          </el-col>
        </el-row>
      </el-card>

      <!-- 数据表格 -->
      <el-card shadow="hover">
        <el-table
          :data="employeeData"
          size="default"
          border
          stripe
          v-loading="loading"
          style="width: 100%"
          @row-click="handleRowClick"
          highlight-current-row
        >
          <el-table-column
            v-for="col in displayColumns"
            :key="col.COLUMN_NAME"
            :prop="col.COLUMN_NAME"
            :label="getColumnLabel(col)"
            min-width="130"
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
import { getTableData, getTableColumns, getTableSampleData } from '../utils/api';
import { Search } from '@element-plus/icons-vue';
import store from '../utils/store';

const loading = ref(false);
const searchKeyword = ref('');
const employeeData = ref([]);
const columns = ref([]);
const pagination = reactive({ page: 1, pageSize: 20, total: 0 });

const displayColumns = computed(() => columns.value.slice(0, 15));

function getColumnLabel(col) {
  const nameCol = store.employeeTable.nameColumn;
  const idCol = store.employeeTable.idColumn;
  const deptCol = store.employeeTable.deptColumn;
  
  if (col.COLUMN_NAME === nameCol) return `${col.COLUMN_NAME} (姓名)`;
  if (col.COLUMN_NAME === idCol) return `${col.COLUMN_NAME} (工号)`;
  if (col.COLUMN_NAME === deptCol) return `${col.COLUMN_NAME} (部门)`;
  return col.COLUMN_NAME;
}

function formatCellValue(val) {
  if (val === null || val === undefined) return '-';
  if (val instanceof Date) return val.toLocaleString('zh-CN');
  return String(val);
}

async function loadData() {
  if (!store.employeeTable.tableName) return;
  loading.value = true;
  try {
    // 先加载列信息（如果还没有）
    if (columns.value.length === 0) {
      const colRes = await getTableColumns(
        store.employeeTable.dbName,
        store.employeeTable.schema,
        store.employeeTable.tableName
      );
      if (colRes.success) columns.value = colRes.data;
    }

    const filters = {};
    if (searchKeyword.value) {
      // 在所有字符串列上搜索
      for (const col of columns.value) {
        if (['varchar', 'nvarchar', 'char', 'nchar', 'text', 'ntext'].includes(col.DATA_TYPE.toLowerCase())) {
          filters[col.COLUMN_NAME] = searchKeyword.value;
        }
      }
    }

    const res = await getTableData(
      store.employeeTable.dbName,
      store.employeeTable.schema,
      store.employeeTable.tableName,
      { page: pagination.page, pageSize: pagination.pageSize, filters: JSON.stringify(filters) }
    );
    if (res.success) {
      employeeData.value = res.data.data;
      pagination.total = res.data.total;
    }
  } catch (err) {
    console.error('加载人员数据失败:', err);
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  pagination.page = 1;
  loadData();
}

function handleRowClick(row) {
  // 可扩展：查看详情
}

function exportEmployees() {
  if (!employeeData.value.length) return;
  const headers = displayColumns.value.map(c => c.COLUMN_NAME);
  const csvRows = [headers.join(',')];
  for (const row of employeeData.value) {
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
  a.download = `员工数据_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

watch(() => store.employeeTable.tableName, () => {
  columns.value = [];
  employeeData.value = [];
  if (store.employeeTable.tableName) loadData();
});

onMounted(() => {
  if (store.employeeTable.tableName) loadData();
});
</script>
