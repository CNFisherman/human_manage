import { reactive } from 'vue';

const store = reactive({
  // 当前选中的数据库
  currentDatabase: localStorage.getItem('hr_current_db') || '',
  // 当前选中的人员表配置
  employeeTable: JSON.parse(localStorage.getItem('hr_employee_table') || 'null') || {
    dbName: '',
    schema: 'dbo',
    tableName: '',
    nameColumn: '',
    idColumn: '',
    deptColumn: '',
  },
  // 当前选中的考勤表配置
  attendanceTable: JSON.parse(localStorage.getItem('hr_attendance_table') || 'null') || {
    dbName: '',
    schema: 'dbo',
    tableName: '',
    employeeColumn: '',
    dateColumn: '',
    timeColumn: '',
    typeColumn: '',
  },
  // 数据库连接状态
  dbConnected: false,
});

export function setCurrentDatabase(dbName) {
  store.currentDatabase = dbName;
  localStorage.setItem('hr_current_db', dbName);
}

export function setEmployeeTable(config) {
  Object.assign(store.employeeTable, config);
  localStorage.setItem('hr_employee_table', JSON.stringify(store.employeeTable));
}

export function setAttendanceTable(config) {
  Object.assign(store.attendanceTable, config);
  localStorage.setItem('hr_attendance_table', JSON.stringify(store.attendanceTable));
}

export function setDbConnected(connected) {
  store.dbConnected = connected;
}

export default store;
