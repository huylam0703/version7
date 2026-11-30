-- Điểm Home cố định cho UAV. Cột NULL nên UAV cũ giữ nguyên dữ liệu.
-- Có điều kiện IF để chạy lại an toàn và để DB mới (Hibernate tự tạo bảng) không bị lỗi.
IF OBJECT_ID(N'dbo.FD_Uavs', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.FD_Uavs', N'HomeLat') IS NULL
        ALTER TABLE dbo.FD_Uavs ADD HomeLat decimal(9,6) NULL;

    IF COL_LENGTH(N'dbo.FD_Uavs', N'HomeLng') IS NULL
        ALTER TABLE dbo.FD_Uavs ADD HomeLng decimal(9,6) NULL;
END
