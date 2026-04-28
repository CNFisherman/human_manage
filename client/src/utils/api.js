import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// 响应拦截
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const msg = error.response?.data?.message || error.message || '请求失败';
    return Promise.reject(new Error(msg));
  }
);

// 数据库连接状态
export const checkStatus = () => api.get('/status');

// 数据库列表
export const getDatabases = () => api.get('/databases');

// 表列表
export const getTables = (dbName) => api.get(`/databases/${dbName}/tables`);

// 表结构
export const getTableColumns = (dbName, schema, tableName) =>
  api.get(`/databases/${dbName}/tables/${schema}/${tableName}/columns`);

// 表行数
export const getTableRowCount = (dbName, schema, tableName) =>
  api.get(`/databases/${dbName}/tables/${schema}/${tableName}/count`);

// 样本数据
export const getTableSampleData = (dbName, schema, tableName, limit = 20) =>
  api.get(`/databases/${dbName}/tables/${schema}/${tableName}/sample`, { params: { limit } });

// 分页查询
export const getTableData = (dbName, schema, tableName, params = {}) =>
  api.get(`/databases/${dbName}/tables/${schema}/${tableName}/data`, { params });

// 考勤统计
export const getAttendanceStats = (data) => api.post('/attendance/stats', data);

// 自定义SQL查询
export const executeQuery = (sql, dbName) => api.post('/query', { sql, dbName });

export default api;
