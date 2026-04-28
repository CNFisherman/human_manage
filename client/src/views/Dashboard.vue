<template>
  <div class="dashboard">
    <!-- 顶部状态卡片 -->
    <el-row :gutter="20" class="status-row">
      <el-col :span="6">
        <el-card shadow="hover" class="status-card">
          <div class="status-icon" style="background: #409EFF20; color: #409EFF;">
            <el-icon :size="32"><Connection /></el-icon>
          </div>
          <div class="status-info">
            <div class="status-label">数据库连接</div>
            <div class="status-value" :style="{ color: status.connected ? '#67C23A' : '#F56C6C' }">
              {{ status.connected ? '已连接' : '未连接' }}
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="status-card">
          <div class="status-icon" style="background: #67C23A20; color: #67C23A;">
            <el-icon :size="32"><Coin /></el-icon>
          </div>
          <div class="status-info">
            <div class="status-label">数据库数量</div>
            <div class="status-value">{{ status.dbCount }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="status-card">
          <div class="status-icon" style="background: #E6A23C20; color: #E6A23C;">
            <el-icon :size="32"><Grid /></el-icon>
          </div>
          <div class="status-info">
            <div class="status-label">数据表数量</div>
            <div class="status-value">{{ status.tableCount }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="status-card">
          <div class="status-icon" style="background: #F56C6C20; color: #F56C6C;">
            <el-icon :size="32"><User /></el-icon>
          </div>
          <div class="status-info">
            <div class="status-label">配置状态</div>
            <div class="status-value" :style="{ color: status.configured ? '#67C23A' : '#E6A23C' }">
              {{ status.configured ? '已配置' : '待配置' }}
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 快捷入口 -->
    <el-row :gutter="20" style="margin-top: 20px;">
      <el-col :span="16">
        <el-card shadow="hover">
          <template #header>
            <span style="font-weight: 600;">快捷操作</span>
          </template>
          <el-row :gutter="16">
            <el-col :span="8">
              <router-link to="/explorer" class="quick-link">
                <el-card shadow="hover" class="quick-card">
                  <el-icon :size="40" color="#409EFF"><Search /></el-icon>
                  <div>探查数据库</div>
                  <div class="quick-desc">浏览考勤库表结构</div>
                </el-card>
              </router-link>
            </el-col>
            <el-col :span="8">
              <router-link to="/employees" class="quick-link">
                <el-card shadow="hover" class="quick-card">
                  <el-icon :size="40" color="#67C23A"><User /></el-icon>
                  <div>人员信息</div>
                  <div class="quick-desc">查看员工基本资料</div>
                </el-card>
              </router-link>
            </el-col>
            <el-col :span="8">
              <router-link to="/attendance" class="quick-link">
                <el-card shadow="hover" class="quick-card">
                  <el-icon :size="40" color="#E6A23C"><Clock /></el-icon>
                  <div>考勤记录</div>
                  <div class="quick-desc">查看打卡明细</div>
                </el-card>
              </router-link>
            </el-col>
          </el-row>
        </el-card>
      </el-col>

      <el-col :span="8">
        <el-card shadow="hover">
          <template #header>
            <span style="font-weight: 600;">使用指南</span>
          </template>
          <el-steps direction="vertical" :active="guideStep" :space="60">
            <el-step title="连接数据库" description="确认数据库连接正常" />
            <el-step title="探查数据库" description="浏览表结构，了解数据" />
            <el-step title="配置映射" description="在设置中配置人员表和考勤表" />
            <el-step title="查看数据" description="开始使用考勤功能" />
          </el-steps>
        </el-card>
      </el-col>
    </el-row>

    <!-- 连接失败提示 -->
    <el-dialog v-model="showConnectDialog" title="数据库连接配置" width="500px" :close-on-click-modal="false">
      <el-alert
        type="error"
        title="数据库连接失败"
        :description="status.errorMsg"
        show-icon
        :closable="false"
        style="margin-bottom: 16px;"
      />
      <p style="color: #666; line-height: 1.8;">
        请检查以下配置项（在 .env 文件中修改）：
      </p>
      <ul style="color: #666; padding-left: 20px; line-height: 2;">
        <li><code>DB_SERVER</code> - 数据库服务器地址</li>
        <li><code>DB_PORT</code> - 数据库端口（默认1433）</li>
        <li><code>DB_USER</code> - 用户名</li>
        <li><code>DB_PASSWORD</code> - 密码</li>
        <li><code>DB_DATABASE</code> - 默认数据库</li>
      </ul>
      <template #footer>
        <el-button type="primary" @click="refreshStatus">重新检测</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { reactive, computed, onMounted, ref } from 'vue';
import { checkStatus, getDatabases, getTables } from '../utils/api';
import store from '../utils/store';

const status = reactive({
  connected: false,
  dbCount: 0,
  tableCount: 0,
  configured: false,
  errorMsg: '',
});
const showConnectDialog = ref(false);

const guideStep = computed(() => {
  let step = 0;
  if (status.connected) step = 1;
  if (status.tableCount > 0) step = 2;
  if (status.configured) step = 3;
  return step;
});

async function refreshStatus() {
  try {
    const res = await checkStatus();
    status.connected = res.success;
    if (res.success) {
      showConnectDialog.value = false;
      // 获取数据库和表数量
      try {
        const dbRes = await getDatabases();
        if (dbRes.success) {
          status.dbCount = dbRes.data.length;
          let totalTables = 0;
          for (const db of dbRes.data.slice(0, 5)) {
            try {
              const tableRes = await getTables(db.name);
              if (tableRes.success) totalTables += tableRes.data.length;
            } catch {}
          }
          status.tableCount = totalTables;
        }
      } catch {}

      // 检查配置状态
      status.configured = !!(
        store.employeeTable.tableName && store.attendanceTable.tableName
      );
    } else {
      status.errorMsg = res.message;
      showConnectDialog.value = true;
    }
  } catch (err) {
    status.connected = false;
    status.errorMsg = err.message;
    showConnectDialog.value = true;
  }
}

onMounted(refreshStatus);
</script>

<style scoped>
.status-row {
  margin-bottom: 0;
}
.status-card {
  display: flex;
  align-items: center;
}
.status-card :deep(.el-card__body) {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
}
.status-icon {
  width: 60px;
  height: 60px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.status-info {
  flex: 1;
}
.status-label {
  font-size: 13px;
  color: #909399;
}
.status-value {
  font-size: 22px;
  font-weight: 700;
  margin-top: 4px;
}
.quick-link {
  text-decoration: none;
  color: inherit;
}
.quick-card {
  text-align: center;
  cursor: pointer;
  transition: transform 0.2s;
}
.quick-card:hover {
  transform: translateY(-4px);
}
.quick-card :deep(.el-card__body) {
  padding: 24px 16px;
}
.quick-desc {
  font-size: 12px;
  color: #909399;
  margin-top: 4px;
}
</style>
