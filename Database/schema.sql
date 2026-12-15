CREATE DATABASE IF NOT EXISTS hostel_complaints;
USE hostel_complaints;

-- 1. Users Table (Students, Wardens, Technicians)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    role ENUM('student', 'warden', 'technician') NOT NULL,
    room_number VARCHAR(20) DEFAULT NULL,
    password_hash VARCHAR(255) DEFAULT NULL
);

SELECT IF(
    EXISTS(
        SELECT 1
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'users'
          AND COLUMN_NAME = 'password_hash'
    ),
    'SELECT ''password_hash already exists - skipping migration''',
    'ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL'
) INTO @auth_migration_sql;

PREPARE auth_migration_stmt FROM @auth_migration_sql;
EXECUTE auth_migration_stmt;
DEALLOCATE PREPARE auth_migration_stmt;

-- 2. Complaints Table
CREATE TABLE IF NOT EXISTS complaints (
    id INT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    technician_id INT DEFAULT NULL,
    room_number VARCHAR(20) NOT NULL,
    category ENUM('Electrical', 'Plumbing', 'Furniture', 'Internet', 'Cleaning') NOT NULL,
    description TEXT NOT NULL,
    status ENUM('Pending', 'Assigned', 'In Progress', 'Resolved') DEFAULT 'Pending',
    remarks TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (technician_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Sample Data: Users
INSERT IGNORE INTO users (name, email, role, room_number) VALUES
('Demo Student 1', 'student1@example.invalid', 'student', 'A-101'),
('Demo Student 2', 'student2@example.invalid', 'student', 'B-204'),
('Demo Warden', 'warden@example.invalid', 'warden', NULL),
('Demo Technician 1', 'technician1@example.invalid', 'technician', NULL),
('Demo Technician 2', 'technician2@example.invalid', 'technician', NULL);

-- Complaints are created by students through the portal.