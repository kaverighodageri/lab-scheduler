-- Smart Constraint-Based Laboratory Timetable and Practical Examination Scheduling System
-- Database Schema (MySQL 8+ / MariaDB via XAMPP)

CREATE DATABASE IF NOT EXISTS lab_scheduler
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE lab_scheduler;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS exam_timetable_entries;
DROP TABLE IF EXISTS lab_timetable_entries;
DROP TABLE IF EXISTS timetable_versions;
DROP TABLE IF EXISTS exams;
DROP TABLE IF EXISTS lab_sessions;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS faculty_exam_availability;
DROP TABLE IF EXISTS faculty_lab_availability;
DROP TABLE IF EXISTS time_slots;
DROP TABLE IF EXISTS faculty_subjects;
DROP TABLE IF EXISTS subjects;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS labs;
DROP TABLE IF EXISTS batches;
DROP TABLE IF EXISTS faculty;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE faculty (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  department VARCHAR(100) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE batches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  strength INT NOT NULL,
  year INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_batches_strength CHECK (strength > 0),
  CONSTRAINT chk_batches_year CHECK (year >= 1 AND year <= 6)
) ENGINE=InnoDB;

CREATE TABLE labs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  capacity INT NOT NULL,
  incharge_faculty_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_labs_capacity CHECK (capacity > 0),
  CONSTRAINT fk_labs_incharge FOREIGN KEY (incharge_faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('COORDINATOR', 'HOD', 'FACULTY', 'LAB_INCHARGE', 'STUDENT') NOT NULL,
  faculty_id INT NULL,
  batch_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  CONSTRAINT fk_users_faculty FOREIGN KEY (faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_users_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE subjects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE faculty_subjects (
  faculty_id INT NOT NULL,
  subject_id INT NOT NULL,
  PRIMARY KEY (faculty_id, subject_id),
  INDEX idx_fs_subject (subject_id),
  CONSTRAINT fk_fs_faculty FOREIGN KEY (faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_fs_subject FOREIGN KEY (subject_id)
    REFERENCES subjects(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE time_slots (
  id INT AUTO_INCREMENT PRIMARY KEY,
  label VARCHAR(20) NOT NULL UNIQUE,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL
) ENGINE=InnoDB;

CREATE TABLE faculty_lab_availability (
  faculty_id INT NOT NULL,
  day ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday') NOT NULL,
  slot_id INT NOT NULL,
  PRIMARY KEY (faculty_id, day, slot_id),
  INDEX idx_fla_day_slot (day, slot_id),
  CONSTRAINT fk_fla_faculty FOREIGN KEY (faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_fla_slot FOREIGN KEY (slot_id)
    REFERENCES time_slots(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE faculty_exam_availability (
  faculty_id INT NOT NULL,
  exam_date DATE NOT NULL,
  slot_id INT NOT NULL,
  PRIMARY KEY (faculty_id, exam_date, slot_id),
  INDEX idx_fea_date_slot (exam_date, slot_id),
  CONSTRAINT fk_fea_faculty FOREIGN KEY (faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_fea_slot FOREIGN KEY (slot_id)
    REFERENCES time_slots(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE settings (
  `key` VARCHAR(64) PRIMARY KEY,
  `value` VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE lab_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject_id INT NOT NULL,
  batch_id INT NOT NULL,
  sessions_per_week INT NOT NULL DEFAULT 1,
  priority INT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ls_subject (subject_id),
  INDEX idx_ls_batch (batch_id),
  CONSTRAINT chk_ls_sessions CHECK (sessions_per_week >= 1 AND sessions_per_week <= 10),
  CONSTRAINT chk_ls_priority CHECK (priority IS NULL OR priority >= 1),
  CONSTRAINT fk_ls_subject FOREIGN KEY (subject_id)
    REFERENCES subjects(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ls_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE exams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject_id INT NOT NULL,
  batch_id INT NOT NULL,
  priority INT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ex_subject (subject_id),
  INDEX idx_ex_batch (batch_id),
  CONSTRAINT chk_ex_priority CHECK (priority IS NULL OR priority >= 1),
  CONSTRAINT fk_ex_subject FOREIGN KEY (subject_id)
    REFERENCES subjects(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ex_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE timetable_versions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('LAB', 'EXAM') NOT NULL,
  status ENUM('DRAFT', 'APPROVED', 'ARCHIVED') NOT NULL,
  generated_by INT NOT NULL,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_by INT NULL,
  approved_at DATETIME NULL,
  lab_version_id INT NULL,
  INDEX idx_tv_type_status (type, status),
  CONSTRAINT fk_tv_generated_by FOREIGN KEY (generated_by)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_tv_approved_by FOREIGN KEY (approved_by)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_tv_lab_version FOREIGN KEY (lab_version_id)
    REFERENCES timetable_versions(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE lab_timetable_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  day ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday') NOT NULL,
  slot_id INT NOT NULL,
  lab_id INT NOT NULL,
  faculty_id INT NOT NULL,
  batch_id INT NOT NULL,
  subject_id INT NOT NULL,
  UNIQUE KEY uq_lab_entry_lab (version_id, day, slot_id, lab_id),
  UNIQUE KEY uq_lab_entry_faculty (version_id, day, slot_id, faculty_id),
  UNIQUE KEY uq_lab_entry_batch (version_id, day, slot_id, batch_id),
  INDEX idx_lte_version (version_id),
  CONSTRAINT fk_lte_version FOREIGN KEY (version_id)
    REFERENCES timetable_versions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_lte_slot FOREIGN KEY (slot_id)
    REFERENCES time_slots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lte_lab FOREIGN KEY (lab_id)
    REFERENCES labs(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lte_faculty FOREIGN KEY (faculty_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lte_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lte_subject FOREIGN KEY (subject_id)
    REFERENCES subjects(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE exam_timetable_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  exam_date DATE NOT NULL,
  slot_id INT NOT NULL,
  lab_id INT NOT NULL,
  examiner_id INT NOT NULL,
  batch_id INT NOT NULL,
  subject_id INT NOT NULL,
  UNIQUE KEY uq_exam_entry_lab (version_id, exam_date, slot_id, lab_id),
  UNIQUE KEY uq_exam_entry_examiner (version_id, exam_date, slot_id, examiner_id),
  UNIQUE KEY uq_exam_entry_batch (version_id, exam_date, slot_id, batch_id),
  INDEX idx_ete_version (version_id),
  CONSTRAINT fk_ete_version FOREIGN KEY (version_id)
    REFERENCES timetable_versions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_ete_slot FOREIGN KEY (slot_id)
    REFERENCES time_slots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ete_lab FOREIGN KEY (lab_id)
    REFERENCES labs(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ete_examiner FOREIGN KEY (examiner_id)
    REFERENCES faculty(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ete_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ete_subject FOREIGN KEY (subject_id)
    REFERENCES subjects(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Seed fixed time slots (read-only in UI)
INSERT INTO time_slots (id, label, start_time, end_time) VALUES
  (1, 'S1', '09:00:00', '11:00:00'),
  (2, 'S2', '11:00:00', '13:00:00'),
  (3, 'S3', '14:00:00', '16:00:00'),
  (4, 'S4', '16:00:00', '18:00:00');

-- Seed default settings
INSERT INTO settings (`key`, `value`) VALUES
  ('exam_start_date', '2026-12-07'),
  ('exam_end_date', '2026-12-11'),
  ('exam_availability_status', 'OPEN');
