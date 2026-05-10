-- ============================================
-- 创建开发环境只读账号 - HR考勤系统专用
-- 执行前请确认你有 sysadmin 或 securityadmin 权限
-- ============================================

-- 1. 创建登录账号
USE [master];
GO

CREATE LOGIN hr_readonly 
WITH PASSWORD = 'HrDev2026_ReadOnly', 
     CHECK_POLICY = ON,
     CHECK_EXPIRATION = OFF;
GO

-- 2. 为考勤数据库创建用户并授权只读
USE [kq];  -- 西电济变考勤库
GO

CREATE USER hr_readonly FOR LOGIN hr_readonly;
GO

-- 只给 SELECT 权限（无法 INSERT/UPDATE/DELETE/DROP）
GRANT SELECT ON DATABASE::kq TO hr_readonly;
GO

-- 3. 为济特考勤库创建用户并授权只读
USE [kq_jt];  -- 济特考勤库
GO

CREATE USER hr_readonly FOR LOGIN hr_readonly;
GO

GRANT SELECT ON DATABASE::kq_jt TO hr_readonly;
GO

-- ============================================
-- 验证权限（可选）
-- ============================================
-- 使用 hr_readonly 账号登录后执行以下语句测试：
-- SELECT * FROM kq.dbo.USERINFO;
-- 预期：可以查询，但无法执行 INSERT/UPDATE/DELETE

-- ============================================
-- 如果需要撤销权限，执行：
-- ============================================
-- USE [master];
-- DROP LOGIN hr_readonly;
-- ============================================
