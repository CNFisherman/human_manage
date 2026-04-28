<template>
  <div class="statistics">
    <!-- 未配置提示 -->
    <el-card v-if="!store.attendanceTable.tableName" shadow="hover">
      <el-empty description="尚未配置考勤表，无法查看统计">
        <el-button type="primary" @click="$router.push('/settings')">前往设置</el-button>
      </el-empty>
    </el-card>

    <template v-else>
      <!-- 日期筛选 -->
      <el-card shadow="hover" style="margin-bottom: 16px;">
        <el-row :gutter="16" align="middle">
          <el-col :span="6">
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
            <el-button type="primary" @click="loadStats" :loading="loading">生成统计</el-button>
          </el-col>
        </el-row>
      </el-card>

      <!-- 统计卡片 -->
      <el-row :gutter="16" style="margin-bottom: 16px;">
        <el-col :span="6">
          <el-card shadow="hover" class="stat-card">
            <div class="stat-icon" style="background: #409EFF20; color: #409EFF;">
              <el-icon :size="28"><Document /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-label">总记录数</div>
              <div class="stat-value">{{ statsData.totalRecords?.toLocaleString() || 0 }}</div>
            </div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="stat-card">
            <div class="stat-icon" style="background: #67C23A20; color: #67C23A;">
              <el-icon :size="28"><User /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-label">涉及员工</div>
              <div class="stat-value">{{ statsData.employeeStats?.length || 0 }}</div>
            </div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="stat-card">
            <div class="stat-icon" style="background: #E6A23C20; color: #E6A23C;">
              <el-icon :size="28"><Calendar /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-label">覆盖天数</div>
              <div class="stat-value">{{ statsData.dateStats?.length || 0 }}</div>
            </div>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="hover" class="stat-card">
            <div class="stat-icon" style="background: #F56C6C20; color: #F56C6C;">
              <el-icon :size="28"><TrendCharts /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-label">日均打卡</div>
              <div class="stat-value">{{ dailyAvg }}</div>
            </div>
          </el-card>
        </el-col>
      </el-row>

      <!-- 图表区 -->
      <el-row :gutter="16" style="margin-bottom: 16px;">
        <el-col :span="12">
          <el-card shadow="hover">
            <template #header><span style="font-weight: 600;">每日打卡趋势</span></template>
            <div ref="dateChartRef" style="height: 320px;"></div>
          </el-card>
        </el-col>
        <el-col :span="12">
          <el-card shadow="hover">
            <template #header><span style="font-weight: 600;">员工打卡排行 (Top 20)</span></template>
            <div ref="employeeChartRef" style="height: 320px;"></div>
          </el-card>
        </el-col>
      </el-row>

      <!-- 明细表格 -->
      <el-row :gutter="16">
        <el-col :span="12">
          <el-card shadow="hover">
            <template #header>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 600;">按日期统计</span>
                <el-button size="small" @click="exportDateStats">导出</el-button>
              </div>
            </template>
            <el-table :data="pagedDateStats" size="small" border stripe max-height="350">
              <el-table-column prop="attendanceDate" label="日期" width="120" />
              <el-table-column prop="recordCount" label="打卡次数" width="100" />
            </el-table>
            <el-pagination
              v-model:current-page="dateStatsPage"
              :page-size="10"
              :total="statsData.dateStats?.length || 0"
              layout="prev, pager, next"
              style="margin-top: 8px; justify-content: center;"
            />
          </el-card>
        </el-col>
        <el-col :span="12">
          <el-card shadow="hover">
            <template #header>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 600;">按员工统计</span>
                <el-button size="small" @click="exportEmpStats">导出</el-button>
              </div>
            </template>
            <el-table :data="pagedEmpStats" size="small" border stripe max-height="350">
              <el-table-column prop="employeeId" label="员工标识" min-width="120" show-overflow-tooltip />
              <el-table-column prop="recordCount" label="打卡次数" width="100" />
              <el-table-column label="首次记录" min-width="150">
                <template #default="{ row }">{{ formatTime(row.firstRecord) }}</template>
              </el-table-column>
              <el-table-column label="末次记录" min-width="150">
                <template #default="{ row }">{{ formatTime(row.lastRecord) }}</template>
              </el-table-column>
            </el-table>
            <el-pagination
              v-model:current-page="empStatsPage"
              :page-size="10"
              :total="statsData.employeeStats?.length || 0"
              layout="prev, pager, next"
              style="margin-top: 8px; justify-content: center;"
            />
          </el-card>
        </el-col>
      </el-row>
    </template>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick, onBeforeUnmount } from 'vue';
import { getAttendanceStats } from '../utils/api';
import store from '../utils/store';
import dayjs from 'dayjs';
import * as echarts from 'echarts';

const loading = ref(false);
const dateRange = ref(null);
const dateChartRef = ref(null);
const employeeChartRef = ref(null);
let dateChart = null;
let employeeChart = null;

const dateStatsPage = ref(1);
const empStatsPage = ref(1);

const statsData = reactive({
  totalRecords: 0,
  dateStats: [],
  employeeStats: [],
});

const dateShortcuts = [
  { text: '本月', value: () => [dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().endOf('month').format('YYYY-MM-DD')] },
  { text: '最近30天', value: () => [dayjs().subtract(30, 'day').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')] },
  { text: '最近90天', value: () => [dayjs().subtract(90, 'day').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')] },
  { text: '最近半年', value: () => [dayjs().subtract(6, 'month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')] },
];

const dailyAvg = computed(() => {
  if (!statsData.dateStats.length) return 0;
  return Math.round(statsData.totalRecords / statsData.dateStats.length);
});

const pagedDateStats = computed(() => {
  const start = (dateStatsPage.value - 1) * 10;
  return statsData.dateStats.slice(start, start + 10);
});

const pagedEmpStats = computed(() => {
  const start = (empStatsPage.value - 1) * 10;
  return statsData.employeeStats.slice(start, start + 10);
});

function formatTime(val) {
  if (!val) return '-';
  if (val instanceof Date) return val.toLocaleString('zh-CN');
  return String(val);
}

async function loadStats() {
  if (!store.attendanceTable.tableName) return;
  loading.value = true;
  try {
    const req = {
      dbName: store.attendanceTable.dbName,
      schema: store.attendanceTable.schema,
      tableName: store.attendanceTable.tableName,
      dateColumn: store.attendanceTable.dateColumn,
      employeeColumn: store.attendanceTable.employeeColumn,
    };
    if (dateRange.value) {
      req.startDate = dateRange.value[0];
      req.endDate = dateRange.value[1];
    }
    const res = await getAttendanceStats(req);
    if (res.success) {
      statsData.totalRecords = res.data.totalRecords;
      statsData.dateStats = res.data.dateStats;
      statsData.employeeStats = res.data.employeeStats;
      await nextTick();
      renderCharts();
    }
  } catch (err) {
    console.error('加载统计失败:', err);
  } finally {
    loading.value = false;
  }
}

function renderCharts() {
  // 日期趋势图
  if (!dateChart && dateChartRef.value) {
    dateChart = echarts.init(dateChartRef.value);
  }
  if (dateChart && statsData.dateStats.length) {
    const recentDates = statsData.dateStats.slice(-30);
    dateChart.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 50, right: 20, top: 20, bottom: 40 },
      xAxis: {
        type: 'category',
        data: recentDates.map(d => d.attendanceDate),
        axisLabel: { rotate: 45, fontSize: 10 },
      },
      yAxis: { type: 'value', name: '打卡次数' },
      series: [{
        type: 'bar',
        data: recentDates.map(d => d.recordCount),
        itemStyle: { color: '#409EFF', borderRadius: [4, 4, 0, 0] },
      }],
    });
  }

  // 员工排行图
  if (!employeeChart && employeeChartRef.value) {
    employeeChart = echarts.init(employeeChartRef.value);
  }
  if (employeeChart && statsData.employeeStats.length) {
    const top20 = statsData.employeeStats.slice(0, 20).reverse();
    employeeChart.setOption({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 100, right: 20, top: 10, bottom: 20 },
      xAxis: { type: 'value', name: '次数' },
      yAxis: {
        type: 'category',
        data: top20.map(d => String(d.employeeId)),
        axisLabel: { fontSize: 10 },
      },
      series: [{
        type: 'bar',
        data: top20.map(d => d.recordCount),
        itemStyle: { color: '#67C23A', borderRadius: [0, 4, 4, 0] },
      }],
    });
  }
}

function exportDateStats() {
  if (!statsData.dateStats.length) return;
  const csv = ['日期,打卡次数', ...statsData.dateStats.map(d => `${d.attendanceDate},${d.recordCount}`)].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `日期统计_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
}

function exportEmpStats() {
  if (!statsData.employeeStats.length) return;
  const csv = [
    '员工标识,打卡次数,首次记录,末次记录',
    ...statsData.employeeStats.map(d => `${d.employeeId},${d.recordCount},${formatTime(d.firstRecord)},${formatTime(d.lastRecord)}`)
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `员工统计_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
}

function handleResize() {
  dateChart?.resize();
  employeeChart?.resize();
}

onMounted(() => {
  window.addEventListener('resize', handleResize);
  if (store.attendanceTable.tableName) loadStats();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  dateChart?.dispose();
  employeeChart?.dispose();
});
</script>

<style scoped>
.stat-card :deep(.el-card__body) {
  display: flex;
  align-items: center;
  gap: 16px;
}
.stat-icon {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.stat-info { flex: 1; }
.stat-label { font-size: 13px; color: #909399; }
.stat-value { font-size: 24px; font-weight: 700; margin-top: 4px; }
</style>
