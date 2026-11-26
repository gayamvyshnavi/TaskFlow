# TaskFlow — Full-Stack Task & Sprint Board

A lightweight, zero-dependency full-stack web application built with **Node.js**, **SQLite (`node:sqlite`)**, and a responsive **HTML/CSS/JS** frontend, complete with **24 automated unit and API tests** via `node:test`.

## Features

- **Backend REST API (`src/server.js`)**:
  - `GET /api/health` — service health check
  - `GET /api/stats` — task counts by status & priority plus completion rate
  - `GET /api/tasks` — list tasks with optional `?status=`, `?priority=`, and `?search=` filters
  - `POST /api/tasks` — create a validated task
  - `GET /api/tasks/:id` — fetch a single task
  - `PATCH /api/tasks/:id` — partially update title, description, status, priority, or due date
  - `DELETE /api/tasks/:id` — delete a task
  - `DELETE /api/tasks/completed` — clear all completed (`done`) tasks
- **SQLite Persistence (`src/store.js`)**: Uses Node's built-in `node:sqlite` (`DatabaseSync`), persisting to `data/taskflow.db` in production and `:memory:` in tests.
- **Validation Layer (`src/validation.js`)**: Strict input validation, date checking (`YYYY-MM-DD`), length limits, and structured `400`/`404` errors.
- **Frontend UI (`public/`)**: Responsive 3-column Kanban board, live statistics bar, search & filters, create/edit modal, and toast notifications.

## Requirements

- **Node.js >= 22.5.0** (verified with Node v24.19.0)
- No `npm install` needed — zero external dependencies.

## Quick Start

```bash
# Run all unit & API tests
npm test

# Start the full-stack app (default: http://localhost:3000)
npm start
```

## Project Structure

```text
taskflow-fullstack/
├── package.json
├── README.md
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── src/
│   ├── index.js
│   ├── server.js
│   ├── store.js
│   └── validation.js
└── tests/
    ├── validation.test.js
    ├── store.test.js
    └── api.test.js
```
