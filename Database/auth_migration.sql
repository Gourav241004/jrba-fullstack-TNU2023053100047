USE hostel_complaints;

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
