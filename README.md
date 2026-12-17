# Smart Constraint-Based Laboratory Timetable and Practical Examination Scheduling System

A complete web application for an engineering-college department to automatically generate, validate, approve, and publish clash-free **weekly laboratory timetables** and **practical examination schedules** using MySQL (XAMPP), Node.js/Express, and vanilla HTML/CSS/JavaScript.

---

## Project Structure

- `lab_scheduler.sql` — MySQL database schema (import in XAMPP phpMyAdmin)
- `backend/` — Node.js + Express REST API, E1/E2/E3/E4 engines, seed script, checks, and tests (runs on port `5000`)
- `frontend/` — Vanilla HTML/CSS/JS UI server + `/api` proxy (runs on port `3000`)

---

## Setup & Run Guide (VS Code + XAMPP)

### 1. Import Database in XAMPP
1. Open **XAMPP Control Panel** and start **MySQL** (port `3306`).
2. Open phpMyAdmin (`http://localhost/phpmyadmin`), click **Import**, choose `lab_scheduler.sql` (from the project root or `backend/lab_scheduler.sql`), and click **Go**.
   *(Or via terminal: `mysql -u root < lab_scheduler.sql`)*

### 2. Run Backend (Terminal 1 in VS Code)
```bash
cd backend
npm install
npm run seed
npm start
```
Backend runs at `http://localhost:5000`.

### 3. Run Frontend (Terminal 2 in VS Code)
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at `http://localhost:3000` (open this URL in your browser).

---

## Demo Logins

| Role | Name | Email | Password | Notes |
|---|---|---|---|---|
| `COORDINATOR` | Coordinator User | `coordinator@college.edu` | `Coord@123` | Master data, availability, priorities, generate/regenerate |
| `HOD` | HOD Computer Science | `hod@college.edu` | `Hod@123` | View drafts/approved, approve timetables, utilization, lab plans |
| `LAB_INCHARGE` | Dr. Ananya Rao | `ananya@college.edu` | `Incharge@123` | All Faculty access + Usage Plan for `L1 - Systems Lab` & `L2 - Networks Lab` |
| `LAB_INCHARGE` | Prof. Vikram Mehta | `vikram@college.edu` | `Incharge@123` | All Faculty access + Usage Plan for `L3 - Database & AI Lab` |
| `FACULTY` | Dr. Priya Nair | `priya@college.edu` | `Faculty@123` | Exam availability (when OPEN), My Duties, approved timetables |
| `FACULTY` | Prof. Arjun Kulkarni | `arjun@college.edu` | `Faculty@123` | Same as above |
| `FACULTY` | Dr. Sneha Iyer | `sneha@college.edu` | `Faculty@123` | Same as above |
| `FACULTY` | Prof. Karthik Verma | `karthik@college.edu` | `Faculty@123` | Same as above |
| `FACULTY` | Dr. Meera Joshi | `meera@college.edu` | `Faculty@123` | Same as above |
| `FACULTY` | Prof. Rohan Desai | `rohan@college.edu` | `Faculty@123` | Same as above |
| `STUDENT` | Student CS-2A | `student.2a@college.edu` | `Student@123` | Approved lab & exam timetables for batch `CS-2A` only |
| `STUDENT` | Student CS-2B | `student.2b@college.edu` | `Student@123` | Batch `CS-2B` only |
| `STUDENT` | Student CS-3A | `student.3a@college.edu` | `Student@123` | Batch `CS-3A` only |
| `STUDENT` | Student CS-3B | `student.3b@college.edu` | `Student@123` | Batch `CS-3B` only |
| `STUDENT` | Student CS-4A | `student.4a@college.edu` | `Student@123` | Batch `CS-4A` only |
| `STUDENT` | Student CS-4B | `student.4b@college.edu` | `Student@123` | Batch `CS-4B` only |

---

## Automated Checks & Tests (inside `backend/`)

```bash
cd backend
npm run check
npm test
```
