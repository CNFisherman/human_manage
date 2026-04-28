<template>
  <div class="explorer">
    <el-row :gutter="20">
      <!-- 左侧：数据库与表列表 -->
      <el-col :span="6">
        <el-card shadow="hover" class="tree-card">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <span style="font-weight: 600;">数据库结构</span>
              <el-button type="primary" size="small" :icon="Refresh" circle @click="loadDatabases" :loading="loading" />
            </div>
          </template>
          <div v-if="loading" style="text-align: center; padding: 40px 0;">
            <el-icon :size="24" class="is-loading"><Loading /></el-icon>
            <p style="color: #909399; margin-top: 8px;">加载中...</p>
          </div>
          <el-tree
            v-else
            :data="treeData"
            :props="treeProps"
            node-key="id"
            highlight-current
            @node-click="handleNodeClick"
            :default-expand-all="false"
            :expand-on-click-node="false"
          >
            <template #default="{ node, data }">
              <span class="tree-node">
                <el-icon v-if="data.type === 'database'" color="#409EFF"><Coin /></el-icon>
                <el-icon v-else-if="data.type === 'table'" color="#67C23A"><Grid /></el-icon>
                <el-icon v-else-if="data.type === 'column'" color="#909399"><Tickets /></el-icon>
                <span style="margin-left: 4px;">{{ node.label }}</span>
                <el-tag v-if="data.type === 'column' && data.dataType" size="small" type="info" style="margin-left: 6px;">
                  {{ data.dataType }}
                </el-tag>
                <el-tag v-if="data.type === 'table' && data.rowCount !== undefined" size="small" style="margin-left: 6px;">
                  {{ data.rowCount }} 行
                </el-tag>
              </span>
            </template>
          </el-tree>
        </el-card>
      </el-col>

      <!-- 右侧：数据展示 -->
      <el-col :span="18">
        <el-card shadow="hover" v-if="!selectedTable">
          <el-empty description="请从左侧选择一张表查看数据">
            <template #image>
              <el-icon :size="80" color="#C0C4CC"><FolderOpened /></el-icon>
            </template>
          </el-empty>
        </el-card>

        <el-card shadow="hover" v-else>
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <div>
                <span style="font-weight: 600; font-size: 16px;">{{ selectedTable.schema }}.{{ selectedTable.tableName }}</span>
                <el-tag size="small" type="info" style="margin-left: 8px;">{{ selectedTable.dbName }}</el-tag>
              </div>
              <div>
                <el-button size="small" :icon="Refresh" @click="loadTableData" :loading="dataLoading">刷新</el-button>
                <el-button size="small" type="primary" :icon="Download" @click="exportData">导出CSV</el-button>
              </div>
            </div>
          </template>

          <!-- 列信息 -->
          <el-collapse v-model="activeCollapse">
            <el-collapse-item title="表结构信息" name="schema">
              <el-table :data="columns" size="small" max-height="200" border>
                <el-table-column prop="ORDINAL_POSITION" label="序号" width="60" />
                <el-table-column prop="COLUMN_NAME" label="列名" min-width="150" />
                <el-table-column prop="DATA_TYPE" label="数据类型" width="120" />
                <el-table-column label="长度" width="80">
                  <template #default="{ row }">
                    {{ row.CHARACTER_MAXIMUM_LENGTH || row.NUMERIC_PRECISION || '-' }}
                  </template>
                </el-table-column>
                <el-table-column prop="IS_NULLABLE" label="允许空" width="70" />
                <el-table-column prop="COLUMN_DEFAULT" label="默认值" min-width="100" />
              </el-table>
            </el-collapse-item>
          </el-collapse>

          <!-- 数据表格 -->
          <div style="margin-top: 16px;">
            <el-table
              :data="tableData"
              size="small"
              border
              stripe
              max-height="500"
              v-loading="dataLoading"
              style="width: 100%"
            >
              <el-table-column
                v-for="col in displayColumns"
                :key="col.COLUMN_NAME"
                :prop="col.COLUMN_NAME"
                :label="col.COLUMN_NAME"
                min-width="140"
                show-overflow-tooltip
              />
            </el-table>
            <div style="margin-top: 12px; display: flex; justify-content: space-between; align-items: center;">
              <span style="color: #909399; font-size: 13px;">
                共 {{ pagination.total }} 条记录
              </span>
              <el-pagination
                v-model:current-page="pagination.page"
                v-model:page-size="pagination.pageSize"
                :total="pagination.total"
                :page-sizes="[20, 50, 100]"
                layout="sizes, prev, pager, next"
                @current-change="loadTableData"
                @size-change="loadTableData"
              />
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { getDatabases, getTables, getTableColumns, getTableRowCount, getTableData } from '../utils/api';
import { Refresh, Download } from '@element-plus/icons-vue';

const loading = ref(false);
const dataLoading = ref(false);
const treeData = ref([]);
const treeProps = { children: 'children', label: 'label' };
const selectedTable = ref(null);
const columns = ref([]);
const displayColumns = ref([]);
const tableData = ref([]);
const activeCollapse = ref([]);

const pagination = reactive({
  page: 1,
  pageSize: 20,
  total: 0,
});

async function loadDatabases() {
  loading.value = true;
  try {
    const res = await getDatabases();
    if (!res.success) return;
    
    treeData.value = res.data.map(db => ({
      id: `db_${db.name}`,
      label: db.name,
      type: 'database',
      dbName: db.name,
      children: [],
    }));

    // 异步加载每个数据库的表
    for (const dbNode of treeData.value) {
      try {
        const tableRes = await getTables(dbNode.dbName);
        if (tableRes.success) {
          for (const t of tableRes.data) {
            let rowCount = 0;
            try {
              const countRes = await getTableRowCount(dbNode.dbName, t.TABLE_SCHEMA, t.TABLE_NAME);
              if (countRes.success) rowCount = countRes.data.rowCount;
            } catch {}
            
            dbNode.children.push({
              id: `tbl_${dbNode.dbName}_${t.TABLE_SCHEMA}_${t.TABLE_NAME}`,
              label: `${t.TABLE_SCHEMA}.${t.TABLE_NAME}`,
              type: 'table',
              dbName: dbNode.dbName,
              schema: t.TABLE_SCHEMA,
              tableName: t.TABLE_NAME,
              rowCount,
              children: [],
            });
          }
        }
      } catch {}
    }
  } finally {
    loading.value = false;
  }
}

async function handleNodeClick(data) {
  if (data.type === 'table') {
    selectedTable.value = data;
    activeCollapse.value = [];
    pagination.page = 1;
    await loadColumns();
    await loadTableData();
  } else if (data.type === 'column') {
    // 点击列不做操作
  } else if (data.type === 'database' && data.children && data.children.length === 0) {
    // 懒加载表的列
    try {
      for (const tableNode of data.children.filter(n => n.type === 'table' && (!n.children || n.children.length === 0))) {
        const colRes = await getTableColumns(data.dbName, tableNode.schema, tableNode.tableName);
        if (colRes.success) {
          tableNode.children = colRes.data.map(col => ({
            id: `col_${data.dbName}_${tableNode.schema}_${tableNode.tableName}_${col.COLUMN_NAME}`,
            label: col.COLUMN_NAME,
            type: 'column',
            dataType: col.DATA_TYPE + (col.CHARACTER_MAXIMUM_LENGTH ? `(${col.CHARACTER_MAXIMUM_LENGTH})` : ''),
          }));
        }
      }
    } catch {}
  }
}

async function loadColumns() {
  if (!selectedTable.value) return;
  try {
    const res = await getTableColumns(
      selectedTable.value.dbName,
      selectedTable.value.schema,
      selectedTable.value.tableName
    );
    if (res.success) {
      columns.value = res.data;
      displayColumns.value = res.data;
    }
  } catch {}
}

async function loadTableData() {
  if (!selectedTable.value) return;
  dataLoading.value = true;
  try {
    const res = await getTableData(
      selectedTable.value.dbName,
      selectedTable.value.schema,
      selectedTable.value.tableName,
      { page: pagination.page, pageSize: pagination.pageSize, filters: '{}' }
    );
    if (res.success) {
      tableData.value = res.data.data;
      pagination.total = res.data.total;
    }
  } catch (err) {
    console.error('加载数据失败:', err);
  } finally {
    dataLoading.value = false;
  }
}

function exportData() {
  if (!tableData.value.length) return;
  
  const headers = displayColumns.value.map(c => c.COLUMN_NAME);
  const csvRows = [headers.join(',')];
  
  for (const row of tableData.value) {
    const values = headers.map(h => {
      let val = row[h];
      if (val === null || val === undefined) val = '';
      if (typeof val === 'string' && (val.includes(',') || val.includes('"') || val.includes('\n'))) {
        val = `"${val.replace(/"/g, '""')}"`;
      }
      return String(val);
    });
    csvRows.push(values.join(','));
  }
  
  const BOM = '\uFEFF';
  const blob = new Blob([BOM + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${selectedTable.value.tableName}_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

onMounted(loadDatabases);
</script>

<style scoped>
.tree-card {
  height: calc(100vh - 130px);
  overflow-y: auto;
}
.tree-card :deep(.el-card__body) {
  padding: 8px;
}
.tree-node {
  display: flex;
  align-items: center;
  font-size: 13px;
}
</style>
