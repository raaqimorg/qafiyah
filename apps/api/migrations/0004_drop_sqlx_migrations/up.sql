set lock_timeout = '5s';
set statement_timeout = '15s';

-- squawk-ignore ban-drop-table -- no code reads the table, which the sqlx migration runner left behind before the Diesel runner replaced it
drop table if exists _sqlx_migrations;
